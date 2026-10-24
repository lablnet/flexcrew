using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows.Automation;
using System.Windows.Forms;

namespace FlexCrewDesktopHelper;

internal static class Program
{
    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new(-4);
    private static readonly UIntPtr FLEXCREW_EVENT_TAG = new(0x464C4558);
    private static readonly object StdoutLock = new();
    private static readonly ConcurrentDictionary<string, AutomationElement> AxRefs = new();
    private static int _axRefCounter;

    private static volatile bool _takeoverWatchEnabled;
    private static long _lastSyntheticMoveTick;
    private static Point _lastExpectedCursor;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetrics(int nIndex);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    private static extern bool SetCursorPos(int x, int y);

    [DllImport("user32.dll")]
    private static extern bool GetCursorInfo(ref CURSORINFO pci);

    [DllImport("user32.dll")]
    private static extern bool DrawIconEx(
        IntPtr hdc,
        int xLeft,
        int yTop,
        IntPtr hIcon,
        int cxWidth,
        int cyHeight,
        uint istepIfAniCur,
        IntPtr hbrFlickerFreeDraw,
        uint diFlags);

    private const int SW_RESTORE = 9;
    private const uint CURSOR_SHOWING = 0x00000001;
    private const uint DI_NORMAL = 0x0003;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int x, y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct CURSORINFO
    {
        public int cbSize;
        public uint flags;
        public IntPtr hCursor;
        public POINT ptScreenPos;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion u;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx, dy;
        public uint mouseData, dwFlags, time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk, wScan;
        public uint dwFlags, time;
        public UIntPtr dwExtraInfo;
    }

    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;
    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const uint MOUSEEVENTF_HWHEEL = 0x01000;
    private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;
    private const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_UNICODE = 0x0004;

    [STAThread]
    public static void Main()
    {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        StartTakeoverWatcher();

        string? line;
        while ((line = Console.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            try
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                int? id = root.TryGetProperty("id", out var idEl) && idEl.ValueKind == JsonValueKind.Number ? idEl.GetInt32() : null;
                string method = root.GetProperty("method").GetString() ?? "";
                var paramsEl = root.TryGetProperty("params", out var p) ? p : default;
                HandleRequest(id, method, paramsEl);
            }
            catch (Exception ex)
            {
                WriteJson(new { jsonrpc = "2.0", error = new { code = -32700, message = ex.Message } });
            }
        }
    }

    private static void WriteJson(object obj)
    {
        string json = JsonSerializer.Serialize(obj);
        lock (StdoutLock)
        {
            Console.WriteLine(json);
            Console.Out.Flush();
        }
    }

    private static void Respond(int? id, object result) => WriteJson(new { jsonrpc = "2.0", id, result });
    private static void RespondError(int? id, string message, int code = -32000) =>
        WriteJson(new { jsonrpc = "2.0", id, error = new { code, message } });

    private static void StartTakeoverWatcher()
    {
        var thread = new Thread(() =>
        {
            Point lastPos = Cursor.Position;
            while (true)
            {
                Thread.Sleep(50);
                Point current = Cursor.Position;
                if (!_takeoverWatchEnabled)
                {
                    lastPos = current;
                    continue;
                }
                long msSinceSynthetic = Environment.TickCount64 - Interlocked.Read(ref _lastSyntheticMoveTick);
                if (msSinceSynthetic < 250)
                {
                    lastPos = current;
                    continue;
                }
                double dx1 = current.X - lastPos.X;
                double dy1 = current.Y - lastPos.Y;
                double dist = Math.Sqrt(dx1 * dx1 + dy1 * dy1);
                double dx2 = current.X - _lastExpectedCursor.X;
                double dy2 = current.Y - _lastExpectedCursor.Y;
                double expectedDist = Math.Sqrt(dx2 * dx2 + dy2 * dy2);
                if (dist > 14 && expectedDist > 14)
                {
                    _takeoverWatchEnabled = false;
                    WriteJson(new { jsonrpc = "2.0", method = "takeover_detected", @params = new { } });
                }
                lastPos = current;
            }
        })
        {
            IsBackground = true
        };
        thread.Start();
    }

    private static void HandleRequest(int? id, string method, JsonElement paramsEl)
    {
        switch (method)
        {
            case "get_capabilities":
                Respond(id, new
                {
                    platform = "win32",
                    displayServer = "win32",
                    permissions = new
                    {
                        platform = "win32",
                        displayServer = "win32",
                        screenRecording = "granted",
                        accessibility = "granted"
                    },
                    features = new[] { "per_monitor_v2", "send_input", "gdi_capture", "uia_tree", "takeover_watch" }
                });
                break;

            case "request_permissions":
                Respond(id, new { platform = "win32", displayServer = "win32", screenRecording = "granted", accessibility = "granted" });
                break;

            case "list_displays":
                var displays = Screen.AllScreens.Select((s, idx) => new
                {
                    id = idx.ToString(),
                    name = s.DeviceName,
                    isPrimary = s.Primary,
                    logicalBounds = new { x = s.Bounds.X, y = s.Bounds.Y, width = s.Bounds.Width, height = s.Bounds.Height },
                    physicalSize = new { width = s.Bounds.Width, height = s.Bounds.Height },
                    scaleFactor = 1.0
                }).ToArray();
                Respond(id, displays);
                break;

            case "list_windows":
                Respond(id, ListWindows(paramsEl));
                break;

            case "capture":
                Respond(id, CaptureScreen(paramsEl));
                break;

            case "focus_app":
                Respond(id, FocusApp(paramsEl));
                break;

            case "mouse_action":
                Respond(id, PerformMouse(paramsEl));
                break;

            case "keyboard_action":
                Respond(id, PerformKeyboard(paramsEl));
                break;

            case "cursor_position":
                var pos = Cursor.Position;
                Respond(id, new { x = pos.X, y = pos.Y });
                break;

            case "get_ax_tree":
                Respond(id, InspectAxTree(paramsEl));
                break;

            case "ax_action":
                Respond(id, PerformAxAction(paramsEl));
                break;

            case "set_takeover_watch":
                _takeoverWatchEnabled = paramsEl.ValueKind == JsonValueKind.Object &&
                    paramsEl.TryGetProperty("enabled", out var en) && en.ValueKind == JsonValueKind.True;
                _lastExpectedCursor = Cursor.Position;
                Respond(id, new { ok = true });
                break;

            default:
                RespondError(id, $"Unknown method: {method}", -32601);
                break;
        }
    }

    private sealed record WindowEntry(
        string windowId,
        int pid,
        string appName,
        string appId,
        string title,
        object bounds,
        string displayId,
        bool isFocused,
        bool isMinimized);

    private static List<WindowEntry> ListWindows(JsonElement paramsEl)
    {
        bool includeMinimized = paramsEl.ValueKind == JsonValueKind.Object &&
            paramsEl.TryGetProperty("includeMinimized", out var im) && im.ValueKind == JsonValueKind.True;
        var fg = GetForegroundWindow();
        var list = new List<WindowEntry>();

        EnumWindows((hWnd, _) =>
        {
            if (!IsWindowVisible(hWnd)) return true;
            bool minimized = IsIconic(hWnd);
            if (!includeMinimized && minimized) return true;
            var sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString();
            if (string.IsNullOrWhiteSpace(title)) return true;
            GetWindowRect(hWnd, out var rect);
            int w = rect.Right - rect.Left;
            int h = rect.Bottom - rect.Top;
            if (!minimized && (w < 20 || h < 20)) return true;
            GetWindowThreadProcessId(hWnd, out uint pid);
            string procName = "unknown";
            try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
            list.Add(new WindowEntry(
                windowId: hWnd.ToInt64().ToString(),
                pid: (int)pid,
                appName: procName,
                appId: procName.ToLowerInvariant(),
                title: title,
                bounds: new { x = rect.Left, y = rect.Top, width = w, height = h },
                displayId: "0",
                isFocused: hWnd == fg,
                isMinimized: minimized
            ));
            return true;
        }, IntPtr.Zero);

        return list;
    }

    private static object FocusApp(JsonElement paramsEl)
    {
        IntPtr targetHwnd = IntPtr.Zero;
        if (paramsEl.TryGetProperty("windowId", out var widEl) && long.TryParse(widEl.GetString(), out long hwndVal))
        {
            targetHwnd = new IntPtr(hwndVal);
        }
        else if (paramsEl.TryGetProperty("pid", out var pidEl) && pidEl.TryGetInt32(out int targetPid))
        {
            var match = ListWindows(default).FirstOrDefault(w => w.pid == targetPid);
            if (match != null && long.TryParse(match.windowId, out long foundHwnd))
                targetHwnd = new IntPtr(foundHwnd);
        }
        else if (paramsEl.TryGetProperty("appName", out var appEl))
        {
            string q = (appEl.GetString() ?? "").ToLowerInvariant();
            var match = ListWindows(default).FirstOrDefault(w => w.appName.ToLowerInvariant().Contains(q));
            if (match != null && long.TryParse(match.windowId, out long foundHwnd))
                targetHwnd = new IntPtr(foundHwnd);
        }

        if (targetHwnd == IntPtr.Zero) return new { ok = false };
        if (IsIconic(targetHwnd)) ShowWindow(targetHwnd, SW_RESTORE);
        bool ok = SetForegroundWindow(targetHwnd);
        return new { ok };
    }

    private static object CaptureScreen(JsonElement paramsEl)
    {
        string target = paramsEl.TryGetProperty("target", out var tEl) ? (tEl.GetString() ?? "display") : "display";
        var bounds = Screen.PrimaryScreen?.Bounds ?? new Rectangle(0, 0, 1920, 1080);
        WindowEntry? windowMeta = null;

        if (target == "display" && paramsEl.TryGetProperty("displayId", out var dEl) && int.TryParse(dEl.GetString(), out int dIdx))
        {
            if (dIdx >= 0 && dIdx < Screen.AllScreens.Length)
                bounds = Screen.AllScreens[dIdx].Bounds;
        }
        else if (target == "region" && paramsEl.TryGetProperty("region", out var regEl) && regEl.ValueKind == JsonValueKind.Object)
        {
            int rx = regEl.TryGetProperty("x", out var xEl) ? (int)Math.Round(xEl.GetDouble()) : 0;
            int ry = regEl.TryGetProperty("y", out var yEl) ? (int)Math.Round(yEl.GetDouble()) : 0;
            int rw = regEl.TryGetProperty("width", out var wEl) ? Math.Max(1, (int)Math.Round(wEl.GetDouble())) : 400;
            int rh = regEl.TryGetProperty("height", out var hEl) ? Math.Max(1, (int)Math.Round(hEl.GetDouble())) : 300;
            bounds = new Rectangle(rx, ry, rw, rh);
        }
        else if (paramsEl.TryGetProperty("windowId", out var widEl) && long.TryParse(widEl.GetString(), out long hwndVal))
        {
            if (GetWindowRect(new IntPtr(hwndVal), out var r) && r.Right > r.Left && r.Bottom > r.Top)
            {
                bounds = new Rectangle(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
                windowMeta = ListWindows(default).FirstOrDefault(w => w.windowId == hwndVal.ToString());
            }
        }

        using var bmp = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp))
        {
            g.CopyFromScreen(bounds.Location, Point.Empty, bounds.Size);
            bool includeCursor = paramsEl.TryGetProperty("includeCursor", out var icEl) && icEl.ValueKind == JsonValueKind.True;
            if (includeCursor)
            {
                var ci = new CURSORINFO { cbSize = Marshal.SizeOf<CURSORINFO>() };
                if (GetCursorInfo(ref ci) && (ci.flags & CURSOR_SHOWING) != 0)
                {
                    IntPtr hdc = g.GetHdc();
                    try
                    {
                        DrawIconEx(hdc, ci.ptScreenPos.x - bounds.X, ci.ptScreenPos.y - bounds.Y, ci.hCursor, 0, 0, 0, IntPtr.Zero, DI_NORMAL);
                    }
                    finally
                    {
                        g.ReleaseHdc(hdc);
                    }
                }
            }
        }

        int maxW = paramsEl.TryGetProperty("maxWidth", out var mw) ? mw.GetInt32() : 1600;
        int maxH = paramsEl.TryGetProperty("maxHeight", out var mh) ? mh.GetInt32() : 1000;
        double scale = Math.Min(1.0, Math.Min((double)maxW / bmp.Width, (double)maxH / bmp.Height));
        int outW = Math.Max(1, (int)Math.Round(bmp.Width * scale));
        int outH = Math.Max(1, (int)Math.Round(bmp.Height * scale));
        using var resized = scale < 1.0 ? new Bitmap(bmp, new Size(outW, outH)) : bmp;
        using var ms = new MemoryStream();
        resized.Save(ms, ImageFormat.Png);

        return new
        {
            mimeType = "image/png",
            dataBase64 = Convert.ToBase64String(ms.ToArray()),
            imageWidth = outW,
            imageHeight = outH,
            logicalBounds = new { x = bounds.X, y = bounds.Y, width = bounds.Width, height = bounds.Height },
            scaleFactor = 1.0,
            windowMeta
        };
    }

    private static (int nx, int ny) NormalizeVirtualScreen(double x, double y)
    {
        int vx = GetSystemMetrics(76); // SM_XVIRTUALSCREEN
        int vy = GetSystemMetrics(77); // SM_YVIRTUALSCREEN
        int vw = Math.Max(1, GetSystemMetrics(78) - 1); // SM_CXVIRTUALSCREEN
        int vh = Math.Max(1, GetSystemMetrics(79) - 1); // SM_CYVIRTUALSCREEN
        int nx = (int)Math.Round(((x - vx) * 65535.0) / vw);
        int ny = (int)Math.Round(((y - vy) * 65535.0) / vh);
        return (Math.Clamp(nx, 0, 65535), Math.Clamp(ny, 0, 65535));
    }

    private static void SmoothMoveCursor(int targetX, int targetY)
    {
        Point start = Cursor.Position;
        double dx = targetX - start.X;
        double dy = targetY - start.Y;
        double dist = Math.Sqrt(dx * dx + dy * dy);
        int steps = dist < 4 ? 1 : Math.Clamp((int)(dist / 24), 4, 18);
        for (int i = 1; i <= steps; i++)
        {
            double t = (double)i / steps;
            int ix = (int)Math.Round(start.X + (targetX - start.X) * t);
            int iy = (int)Math.Round(start.Y + (targetY - start.Y) * t);
            Interlocked.Exchange(ref _lastSyntheticMoveTick, Environment.TickCount64);
            _lastExpectedCursor = new Point(ix, iy);
            SetCursorPos(ix, iy);
            if (steps > 1) Thread.Sleep(4);
        }
    }

    private static object PerformMouse(JsonElement paramsEl)
    {
        string type = paramsEl.GetProperty("type").GetString() ?? "click";
        double x = paramsEl.TryGetProperty("x", out var xEl) ? xEl.GetDouble() : 0;
        double y = paramsEl.TryGetProperty("y", out var yEl) ? yEl.GetDouble() : 0;
        var (nx, ny) = NormalizeVirtualScreen(x, y);

        var inputs = new List<INPUT>();
        void AddMouse(uint flags, int mx = 0, int my = 0, uint data = 0)
        {
            inputs.Add(new INPUT
            {
                type = INPUT_MOUSE,
                u = new InputUnion { mi = new MOUSEINPUT { dx = mx, dy = my, dwFlags = flags, mouseData = data, dwExtraInfo = FLEXCREW_EVENT_TAG } }
            });
        }

        uint absMove = MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK | MOUSEEVENTF_MOVE;

        if (type == "move")
        {
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            AddMouse(absMove, nx, ny);
        }
        else if (type == "down")
        {
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            AddMouse(absMove | MOUSEEVENTF_LEFTDOWN, nx, ny);
        }
        else if (type == "up")
        {
            AddMouse(absMove | MOUSEEVENTF_LEFTUP, nx, ny);
        }
        else if (type == "drag")
        {
            double ex = paramsEl.TryGetProperty("endX", out var exEl) ? exEl.GetDouble() : x;
            double ey = paramsEl.TryGetProperty("endY", out var eyEl) ? eyEl.GetDouble() : y;
            var (enx, eny) = NormalizeVirtualScreen(ex, ey);
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            SendInput(1, new[] { new INPUT { type = INPUT_MOUSE, u = new InputUnion { mi = new MOUSEINPUT { dx = nx, dy = ny, dwFlags = absMove | MOUSEEVENTF_LEFTDOWN, dwExtraInfo = FLEXCREW_EVENT_TAG } } } }, Marshal.SizeOf<INPUT>());
            Thread.Sleep(40);
            SmoothMoveCursor((int)Math.Round(ex), (int)Math.Round(ey));
            AddMouse(absMove | MOUSEEVENTF_LEFTUP, enx, eny);
        }
        else if (type is "click" or "double_click" or "triple_click")
        {
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            int count = type == "triple_click" ? 3 : (type == "double_click" ? 2 : 1);
            for (int i = 0; i < count; i++)
            {
                AddMouse(absMove | MOUSEEVENTF_LEFTDOWN, nx, ny);
                AddMouse(absMove | MOUSEEVENTF_LEFTUP, nx, ny);
            }
        }
        else if (type == "right_click")
        {
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            AddMouse(absMove | MOUSEEVENTF_RIGHTDOWN, nx, ny);
            AddMouse(absMove | MOUSEEVENTF_RIGHTUP, nx, ny);
        }
        else if (type == "middle_click")
        {
            SmoothMoveCursor((int)Math.Round(x), (int)Math.Round(y));
            AddMouse(absMove | MOUSEEVENTF_MIDDLEDOWN, nx, ny);
            AddMouse(absMove | MOUSEEVENTF_MIDDLEUP, nx, ny);
        }
        else if (type == "scroll")
        {
            int dy = paramsEl.TryGetProperty("deltaY", out var dEl) ? (int)Math.Round(dEl.GetDouble() * 120) : -120;
            int dx = paramsEl.TryGetProperty("deltaX", out var dxEl) ? (int)Math.Round(dxEl.GetDouble() * 120) : 0;
            AddMouse(absMove, nx, ny);
            if (dy != 0) AddMouse(MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)dy));
            if (dx != 0) AddMouse(MOUSEEVENTF_HWHEEL, 0, 0, unchecked((uint)dx));
        }

        if (inputs.Count > 0)
        {
            Interlocked.Exchange(ref _lastSyntheticMoveTick, Environment.TickCount64);
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
        }

        return new { ok = true, appliedMode = "foreground" };
    }

    private static ushort? VirtualKeyFor(string key)
    {
        var map = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
        {
            ["Return"] = 0x0D, ["Enter"] = 0x0D, ["Tab"] = 0x09, ["Space"] = 0x20,
            ["Backspace"] = 0x08, ["Delete"] = 0x2E, ["Escape"] = 0x1B, ["Esc"] = 0x1B,
            ["ArrowLeft"] = 0x25, ["Left"] = 0x25, ["ArrowUp"] = 0x26, ["Up"] = 0x26,
            ["ArrowRight"] = 0x27, ["Right"] = 0x27, ["ArrowDown"] = 0x28, ["Down"] = 0x28,
            ["Home"] = 0x24, ["End"] = 0x23, ["PageUp"] = 0x21, ["PageDown"] = 0x22,
            ["F1"] = 0x70, ["F2"] = 0x71, ["F3"] = 0x72, ["F4"] = 0x73, ["F5"] = 0x74, ["F6"] = 0x75,
            ["F7"] = 0x76, ["F8"] = 0x77, ["F9"] = 0x78, ["F10"] = 0x79, ["F11"] = 0x7A, ["F12"] = 0x7B,
            ["-"] = 0xBD, ["Minus"] = 0xBD, ["="] = 0xBB, ["Equal"] = 0xBB,
            ["["] = 0xDB, ["BracketLeft"] = 0xDB, ["]"] = 0xDD, ["BracketRight"] = 0xDD,
            ["\\"] = 0xDC, ["Backslash"] = 0xDC, [";"] = 0xBA, ["Semicolon"] = 0xBA,
            ["'"] = 0xDE, ["Quote"] = 0xDE, [","] = 0xBC, ["Comma"] = 0xBC,
            ["."] = 0xBE, ["Period"] = 0xBE, ["/"] = 0xBF, ["Slash"] = 0xBF,
            ["`"] = 0xC0, ["Backquote"] = 0xC0,
        };
        if (map.TryGetValue(key, out ushort vk)) return vk;
        if (key.Length == 1)
        {
            char c = char.ToUpperInvariant(key[0]);
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return c;
        }
        return null;
    }

    private static List<ushort> ModifierKeys(JsonElement paramsEl)
    {
        var list = new List<ushort>();
        if (!paramsEl.TryGetProperty("modifiers", out var modsEl) || modsEl.ValueKind != JsonValueKind.Array)
            return list;
        foreach (var m in modsEl.EnumerateArray())
        {
            switch ((m.GetString() ?? "").ToLowerInvariant())
            {
                case "ctrl":
                case "control":
                case "cmd":
                case "command":
                    list.Add(0x11); // VK_CONTROL
                    break;
                case "alt":
                case "option":
                    list.Add(0x12); // VK_MENU
                    break;
                case "shift":
                    list.Add(0x10); // VK_SHIFT
                    break;
                case "win":
                case "meta":
                case "super":
                    list.Add(0x5B); // VK_LWIN
                    break;
            }
        }
        return list;
    }

    private static bool IsFocusedElementPassword()
    {
        try
        {
            var focused = AutomationElement.FocusedElement;
            return focused != null && focused.Current.IsPassword;
        }
        catch
        {
            return false;
        }
    }

    private static object PerformKeyboard(JsonElement paramsEl)
    {
        if (IsFocusedElementPassword())
            return new { ok = false, blockedSecureField = true, error = "Focused input is a secure password field." };

        string type = paramsEl.GetProperty("type").GetString() ?? "press_key";
        if (type == "type_text")
        {
            string text = paramsEl.TryGetProperty("text", out var tEl) ? tEl.GetString() ?? "" : "";
            var inputs = new List<INPUT>();
            foreach (char ch in text)
            {
                inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE, dwExtraInfo = FLEXCREW_EVENT_TAG } } });
                inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, dwExtraInfo = FLEXCREW_EVENT_TAG } } });
            }
            if (inputs.Count > 0)
                SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
            return new { ok = true };
        }

        string key = paramsEl.TryGetProperty("key", out var kEl) ? (kEl.GetString() ?? "Return") : "Return";
        ushort? vk = VirtualKeyFor(key);
        if (vk == null) return new { ok = false, error = $"Unsupported key: {key}" };

        var mods = ModifierKeys(paramsEl);
        var downInputs = new List<INPUT>();
        foreach (ushort m in mods)
            downInputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wVk = m, dwExtraInfo = FLEXCREW_EVENT_TAG } } });
        downInputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wVk = vk.Value, dwExtraInfo = FLEXCREW_EVENT_TAG } } });
        SendInput((uint)downInputs.Count, downInputs.ToArray(), Marshal.SizeOf<INPUT>());

        if (type == "hold_key")
        {
            int ms = paramsEl.TryGetProperty("duration_ms", out var dEl) ? Math.Clamp(dEl.GetInt32(), 50, 5000) : 500;
            Thread.Sleep(ms);
        }

        var upInputs = new List<INPUT>
        {
            new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wVk = vk.Value, dwFlags = KEYEVENTF_KEYUP, dwExtraInfo = FLEXCREW_EVENT_TAG } } }
        };
        for (int i = mods.Count - 1; i >= 0; i--)
            upInputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new InputUnion { ki = new KEYBDINPUT { wVk = mods[i], dwFlags = KEYEVENTF_KEYUP, dwExtraInfo = FLEXCREW_EVENT_TAG } } });
        SendInput((uint)upInputs.Count, upInputs.ToArray(), Marshal.SizeOf<INPUT>());

        return new { ok = true };
    }

    private static object InspectAxTree(JsonElement paramsEl)
    {
        int pid = paramsEl.TryGetProperty("pid", out var pidEl) ? pidEl.GetInt32() : 0;
        int maxDepth = paramsEl.TryGetProperty("maxDepth", out var mdEl) ? mdEl.GetInt32() : 14;
        int maxNodes = paramsEl.TryGetProperty("maxNodes", out var mnEl) ? mnEl.GetInt32() : 350;
        string? filterRole = paramsEl.TryGetProperty("filterRole", out var frEl) ? frEl.GetString()?.ToLowerInvariant() : null;

        AxRefs.Clear();
        var nodes = new List<object>();
        bool truncated = false;
        string appName = "win32";
        try { if (pid > 0) appName = Process.GetProcessById(pid).ProcessName; } catch { }

        AutomationElement? root = null;
        if (paramsEl.TryGetProperty("windowId", out var widEl) && long.TryParse(widEl.GetString(), out long hwndVal))
        {
            try { root = AutomationElement.FromHandle(new IntPtr(hwndVal)); } catch { }
        }
        if (root == null && pid > 0)
        {
            try
            {
                root = AutomationElement.RootElement.FindFirst(
                    TreeScope.Children,
                    new PropertyCondition(AutomationElement.ProcessIdProperty, pid));
            }
            catch { }
        }
        if (root == null) return new { pid, appName, appId = appName.ToLowerInvariant(), truncated = false, nodes };

        var walker = TreeWalker.ControlViewWalker;
        void Walk(AutomationElement el, int depth)
        {
            if (nodes.Count >= maxNodes) { truncated = true; return; }
            if (depth > maxDepth) return;
            try
            {
                string role = el.Current.ControlType.ProgrammaticName.Replace("ControlType.", "");
                string name = el.Current.Name ?? "";
                if (filterRole == null || role.ToLowerInvariant().Contains(filterRole))
                {
                    string refId = $"ax-{Interlocked.Increment(ref _axRefCounter)}";
                    AxRefs[refId] = el;
                    var rect = el.Current.BoundingRectangle;
                    nodes.Add(new
                    {
                        refId,
                        role,
                        title = string.IsNullOrEmpty(name) ? null : name,
                        enabled = el.Current.IsEnabled,
                        focused = el.Current.HasKeyboardFocus,
                        bounds = rect.IsEmpty || double.IsInfinity(rect.Width)
                            ? null
                            : new { x = (int)Math.Round(rect.X), y = (int)Math.Round(rect.Y), width = (int)Math.Round(rect.Width), height = (int)Math.Round(rect.Height) }
                    });
                }

                var child = walker.GetFirstChild(el);
                while (child != null && nodes.Count < maxNodes)
                {
                    Walk(child, depth + 1);
                    child = walker.GetNextSibling(child);
                }
            }
            catch { }
        }

        Walk(root, 0);
        return new { pid, appName, appId = appName.ToLowerInvariant(), truncated, nodes };
    }

    private static object PerformAxAction(JsonElement paramsEl)
    {
        string refId = paramsEl.TryGetProperty("refId", out var rEl) ? (rEl.GetString() ?? "") : "";
        string action = paramsEl.TryGetProperty("action", out var aEl) ? (aEl.GetString() ?? "press") : "press";
        if (!AxRefs.TryGetValue(refId, out var el))
            return new { ok = false, fallbackRecommended = true, error = "Unknown refId; re-run inspect_tree." };

        try
        {
            if (action == "focus")
            {
                el.SetFocus();
                return new { ok = true };
            }
            if (action == "set_value" && paramsEl.TryGetProperty("value", out var vEl) &&
                el.TryGetCurrentPattern(ValuePattern.Pattern, out var vpObj) && vpObj is ValuePattern vp)
            {
                if (el.Current.IsPassword)
                {
                    return new { ok = false, blockedSecureField = true, error = "Refusing to set value on a password field." };
                }
                vp.SetValue(vEl.GetString() ?? "");
                return new { ok = true };
            }
            if (el.TryGetCurrentPattern(InvokePattern.Pattern, out var ipObj) && ipObj is InvokePattern ip)
            {
                ip.Invoke();
                return new { ok = true };
            }
            if (el.TryGetCurrentPattern(TogglePattern.Pattern, out var tpObj) && tpObj is TogglePattern tp)
            {
                tp.Toggle();
                return new { ok = true };
            }
            return new { ok = false, fallbackRecommended = true, error = "Control does not expose Invoke/Value/Toggle pattern." };
        }
        catch (Exception ex)
        {
            return new { ok = false, fallbackRecommended = true, error = ex.Message };
        }
    }
}
