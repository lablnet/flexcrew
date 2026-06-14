using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;

namespace FlexCrewDesktopHelper;

internal static class Program
{
    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new(-4);
    private static readonly UIntPtr FLEXCREW_EVENT_TAG = new(0x464C4558);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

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

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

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
        Console.WriteLine(JsonSerializer.Serialize(obj));
    }

    private static void Respond(int? id, object result) => WriteJson(new { jsonrpc = "2.0", id, result });
    private static void RespondError(int? id, string message, int code = -32000) =>
        WriteJson(new { jsonrpc = "2.0", id, error = new { code, message } });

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
                    features = new[] { "per_monitor_v2", "send_input", "gdi_capture" }
                });
                break;

            case "request_permissions":
                Respond(id, new { platform = "win32", screenRecording = "granted", accessibility = "granted" });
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
                var fg = GetForegroundWindow();
                var list = new List<object>();
                EnumWindows((hWnd, _) =>
                {
                    if (!IsWindowVisible(hWnd)) return true;
                    var sb = new StringBuilder(512);
                    GetWindowText(hWnd, sb, sb.Capacity);
                    string title = sb.ToString();
                    if (string.IsNullOrWhiteSpace(title)) return true;
                    GetWindowRect(hWnd, out var rect);
                    int w = rect.Right - rect.Left;
                    int h = rect.Bottom - rect.Top;
                    if (w < 20 || h < 20) return true;
                    GetWindowThreadProcessId(hWnd, out uint pid);
                    string procName = "unknown";
                    try { procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
                    list.Add(new
                    {
                        windowId = hWnd.ToInt64().ToString(),
                        pid = (int)pid,
                        appName = procName,
                        appId = procName.ToLowerInvariant(),
                        title,
                        bounds = new { x = rect.Left, y = rect.Top, width = w, height = h },
                        displayId = "0",
                        isFocused = hWnd == fg,
                        isMinimized = false
                    });
                    return true;
                }, IntPtr.Zero);
                Respond(id, list);
                break;

            case "capture":
                Respond(id, CaptureScreen(paramsEl));
                break;

            case "focus_app":
                if (paramsEl.TryGetProperty("windowId", out var widEl) && long.TryParse(widEl.GetString(), out long hwndVal))
                {
                    bool ok = SetForegroundWindow(new IntPtr(hwndVal));
                    Respond(id, new { ok });
                }
                else
                {
                    RespondError(id, "windowId is required on Windows");
                }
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
                Respond(id, new { pid = 0, appName = "win32", appId = "win32", truncated = false, nodes = Array.Empty<object>() });
                break;

            case "ax_action":
                Respond(id, new { ok = false, fallbackRecommended = true });
                break;

            case "set_takeover_watch":
                Respond(id, new { ok = true });
                break;

            default:
                RespondError(id, $"Unknown method: {method}", -32601);
                break;
        }
    }

    private static object CaptureScreen(JsonElement paramsEl)
    {
        var bounds = Screen.PrimaryScreen?.Bounds ?? new Rectangle(0, 0, 1920, 1080);
        if (paramsEl.TryGetProperty("windowId", out var widEl) && long.TryParse(widEl.GetString(), out long hwndVal))
        {
            if (GetWindowRect(new IntPtr(hwndVal), out var r) && r.Right > r.Left && r.Bottom > r.Top)
            {
                bounds = new Rectangle(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
            }
        }
        using var bmp = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp))
        {
            g.CopyFromScreen(bounds.Location, Point.Empty, bounds.Size);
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
            scaleFactor = 1.0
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
        if (type == "move") AddMouse(absMove, nx, ny);
        else if (type is "click" or "double_click" or "triple_click")
        {
            int count = type == "triple_click" ? 3 : (type == "double_click" ? 2 : 1);
            for (int i = 0; i < count; i++)
            {
                AddMouse(absMove | MOUSEEVENTF_LEFTDOWN, nx, ny);
                AddMouse(absMove | MOUSEEVENTF_LEFTUP, nx, ny);
            }
        }
        else if (type == "right_click")
        {
            AddMouse(absMove | MOUSEEVENTF_RIGHTDOWN, nx, ny);
            AddMouse(absMove | MOUSEEVENTF_RIGHTUP, nx, ny);
        }
        else if (type == "middle_click")
        {
            AddMouse(absMove | MOUSEEVENTF_MIDDLEDOWN, nx, ny);
            AddMouse(absMove | MOUSEEVENTF_MIDDLEUP, nx, ny);
        }
        else if (type == "scroll")
        {
            int dy = paramsEl.TryGetProperty("deltaY", out var dEl) ? (int)dEl.GetDouble() * 120 : -120;
            AddMouse(absMove, nx, ny);
            AddMouse(MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)dy));
        }

        if (inputs.Count > 0)
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());

        return new { ok = true, appliedMode = "foreground" };
    }

    private static object PerformKeyboard(JsonElement paramsEl)
    {
        string type = paramsEl.GetProperty("type").GetString() ?? "key_press";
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
        return new { ok = true };
    }
}
