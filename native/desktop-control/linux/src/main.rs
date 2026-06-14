use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::io::{self, BufRead, Write};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Deserialize)]
struct RpcRequest {
    id: Option<Value>,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Serialize)]
struct RpcResponse<'a> {
    jsonrpc: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<Value>,
}

struct TakeoverState {
    enabled: AtomicBool,
    suppress_until_ms: Mutex<u128>,
    expected_x: AtomicI32,
    expected_y: AtomicI32,
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn detect_display_server() -> &'static str {
    if env::var("WAYLAND_DISPLAY").is_ok()
        || env::var("XDG_SESSION_TYPE").map(|v| v == "wayland").unwrap_or(false)
    {
        "wayland"
    } else {
        "x11"
    }
}

fn write_json_line(stdout_lock: &Arc<Mutex<()>>, line: &str) {
    let _guard = stdout_lock.lock().ok();
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{}", line);
    let _ = out.flush();
}

fn respond(stdout_lock: &Arc<Mutex<()>>, id: Option<Value>, result: Value) {
    let payload = RpcResponse {
        jsonrpc: "2.0",
        id,
        result: Some(result),
        error: None,
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        write_json_line(stdout_lock, &line);
    }
}

fn respond_error(stdout_lock: &Arc<Mutex<()>>, id: Option<Value>, message: &str, code: i32) {
    let payload = RpcResponse {
        jsonrpc: "2.0",
        id,
        result: None,
        error: Some(json!({ "code": code, "message": message })),
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        write_json_line(stdout_lock, &line);
    }
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((data.len() + 2) / 3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

fn png_dimensions(bytes: &[u8]) -> (u32, u32) {
    if bytes.len() >= 24 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        return (w.max(1), h.max(1));
    }
    (1920, 1080)
}

fn list_displays(display_server: &str) -> Vec<Value> {
    if display_server == "x11" {
        if let Ok(out) = Command::new("xrandr").arg("--query").output() {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut displays = Vec::new();
            for line in text.lines() {
                if !line.contains(" connected") {
                    continue;
                }
                let parts: Vec<&str> = line.split_whitespace().collect();
                let name = parts.first().copied().unwrap_or("Display");
                let is_primary = line.contains(" primary ");
                for token in &parts {
                    if let Some((wh, xy)) = token.split_once('+') {
                        if let (Some((w_s, h_s)), Some((x_s, y_s))) = (wh.split_once('x'), xy.split_once('+')) {
                            if let (Ok(w), Ok(h), Ok(x), Ok(y)) = (
                                w_s.parse::<i32>(),
                                h_s.parse::<i32>(),
                                x_s.parse::<i32>(),
                                y_s.parse::<i32>(),
                            ) {
                                let id = displays.len().to_string();
                                displays.push(json!({
                                    "id": id,
                                    "name": name,
                                    "isPrimary": is_primary,
                                    "logicalBounds": { "x": x, "y": y, "width": w, "height": h },
                                    "physicalSize": { "width": w, "height": h },
                                    "scaleFactor": 1.0
                                }));
                                break;
                            }
                        }
                    }
                }
            }
            if !displays.is_empty() {
                return displays;
            }
        }
    }
    vec![json!({
        "id": "0",
        "name": "Primary Display",
        "isPrimary": true,
        "logicalBounds": { "x": 0, "y": 0, "width": 1920, "height": 1080 },
        "physicalSize": { "width": 1920, "height": 1080 },
        "scaleFactor": 1.0
    })]
}

fn active_window_id_x11() -> Option<String> {
    let out = Command::new("xdotool").arg("getactivewindow").output().ok()?;
    if !out.status.success() {
        return None;
    }
    let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
    raw.parse::<u64>().ok().map(|n| format!("0x{:08x}", n))
}

fn list_windows(display_server: &str) -> Vec<Value> {
    if display_server != "x11" {
        return Vec::new();
    }
    let active_hex = active_window_id_x11().unwrap_or_default();
    let Ok(out) = Command::new("wmctrl").args(["-l", "-G", "-p"]).output() else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&out.stdout);
    let mut list = Vec::new();
    for line in text.lines() {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 8 {
            continue;
        }
        let wid = cols[0].to_lowercase();
        let pid: i32 = cols[2].parse().unwrap_or(0);
        let x: i32 = cols[3].parse().unwrap_or(0);
        let y: i32 = cols[4].parse().unwrap_or(0);
        let w: i32 = cols[5].parse().unwrap_or(0);
        let h: i32 = cols[6].parse().unwrap_or(0);
        if w < 20 || h < 20 {
            continue;
        }
        let title = cols[7..].join(" ");
        let proc_name = fs::read_to_string(format!("/proc/{}/comm", pid))
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|_| "x11-app".to_string());
        list.push(json!({
            "windowId": wid,
            "pid": pid,
            "appName": proc_name,
            "appId": proc_name.to_lowercase(),
            "title": title,
            "bounds": { "x": x, "y": y, "width": w, "height": h },
            "displayId": "0",
            "isFocused": wid == active_hex,
            "isMinimized": false
        }));
    }
    list
}

fn focus_app(display_server: &str, params: &Value) -> Value {
    if display_server != "x11" {
        return json!({ "ok": false });
    }
    if let Some(wid) = params["windowId"].as_str() {
        let ok = Command::new("wmctrl").args(["-i", "-a", wid]).status().map(|s| s.success()).unwrap_or(false);
        return json!({ "ok": ok });
    }
    if let Some(pid) = params["pid"].as_i64() {
        if let Some(win) = list_windows(display_server).into_iter().find(|w| w["pid"].as_i64() == Some(pid)) {
            if let Some(wid) = win["windowId"].as_str() {
                let ok = Command::new("wmctrl").args(["-i", "-a", wid]).status().map(|s| s.success()).unwrap_or(false);
                return json!({ "ok": ok });
            }
        }
    }
    if let Some(app_name) = params["appName"].as_str() {
        let q = app_name.to_lowercase();
        if let Some(win) = list_windows(display_server)
            .into_iter()
            .find(|w| w["appName"].as_str().unwrap_or("").to_lowercase().contains(&q))
        {
            if let Some(wid) = win["windowId"].as_str() {
                let ok = Command::new("wmctrl").args(["-i", "-a", wid]).status().map(|s| s.success()).unwrap_or(false);
                return json!({ "ok": ok });
            }
        }
    }
    json!({ "ok": false })
}

fn capture_screen(display_server: &str, params: &Value) -> Result<Value, String> {
    let tmp_path = format!("/tmp/flexcrew-cap-{}.png", now_ms());
    let target = params["target"].as_str().unwrap_or("display");
    let mut bounds = json!({ "x": 0, "y": 0, "width": 1920, "height": 1080 });
    let mut window_meta = Value::Null;

    let mut captured = false;
    if display_server == "wayland" {
        if target == "region" && params["region"].is_object() {
            let rx = params["region"]["x"].as_i64().unwrap_or(0);
            let ry = params["region"]["y"].as_i64().unwrap_or(0);
            let rw = params["region"]["width"].as_i64().unwrap_or(400).max(1);
            let rh = params["region"]["height"].as_i64().unwrap_or(300).max(1);
            bounds = json!({ "x": rx, "y": ry, "width": rw, "height": rh });
            let geom = format!("{},{} {}x{}", rx, ry, rw, rh);
            captured = Command::new("grim").args(["-g", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
        } else {
            captured = Command::new("grim").arg(&tmp_path).status().map(|s| s.success()).unwrap_or(false);
        }
    } else {
        if target == "region" && params["region"].is_object() {
            let rx = params["region"]["x"].as_i64().unwrap_or(0);
            let ry = params["region"]["y"].as_i64().unwrap_or(0);
            let rw = params["region"]["width"].as_i64().unwrap_or(400).max(1);
            let rh = params["region"]["height"].as_i64().unwrap_or(300).max(1);
            bounds = json!({ "x": rx, "y": ry, "width": rw, "height": rh });
            let geom = format!("{}x{}+{}+{}", rw, rh, rx, ry);
            captured = Command::new("maim").args(["-g", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false)
                || Command::new("import").args(["-window", "root", "-crop", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
        } else if let Some(wid) = params["windowId"].as_str() {
            if let Some(win) = list_windows(display_server).into_iter().find(|w| w["windowId"].as_str() == Some(wid)) {
                bounds = win["bounds"].clone();
                window_meta = win;
            }
            captured = Command::new("maim").args(["-i", wid, &tmp_path]).status().map(|s| s.success()).unwrap_or(false)
                || Command::new("import").args(["-window", wid, &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
        } else {
            if let Some(d) = list_displays(display_server).into_iter().next() {
                bounds = d["logicalBounds"].clone();
            }
            captured = Command::new("maim").arg(&tmp_path).status().map(|s| s.success()).unwrap_or(false)
                || Command::new("scrot").arg(&tmp_path).status().map(|s| s.success()).unwrap_or(false)
                || Command::new("import").args(["-window", "root", &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
        }
    }

    if !captured {
        let _ = fs::remove_file(&tmp_path);
        return Err("Failed to capture screen (install maim/scrot/imagemagick on X11 or grim on Wayland)".to_string());
    }

    let bytes = fs::read(&tmp_path).map_err(|e| format!("Failed reading capture: {}", e))?;
    let _ = fs::remove_file(&tmp_path);
    let (w, h) = png_dimensions(&bytes);

    Ok(json!({
        "mimeType": "image/png",
        "dataBase64": base64_encode(&bytes),
        "imageWidth": w,
        "imageHeight": h,
        "logicalBounds": bounds,
        "scaleFactor": 1.0,
        "windowMeta": window_meta
    }))
}

fn mark_synthetic_move(takeover: &Arc<TakeoverState>, x: i32, y: i32) {
    takeover.expected_x.store(x, Ordering::Relaxed);
    takeover.expected_y.store(y, Ordering::Relaxed);
    if let Ok(mut guard) = takeover.suppress_until_ms.lock() {
        *guard = now_ms() + 300;
    }
}

fn cursor_position_x11() -> Option<(i32, i32)> {
    let out = Command::new("xdotool").args(["getmouselocation", "--shell"]).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let mut x = None;
    let mut y = None;
    for line in text.lines() {
        if let Some(v) = line.strip_prefix("X=") {
            x = v.trim().parse::<i32>().ok();
        } else if let Some(v) = line.strip_prefix("Y=") {
            y = v.trim().parse::<i32>().ok();
        }
    }
    match (x, y) {
        (Some(cx), Some(cy)) => Some((cx, cy)),
        _ => None,
    }
}

fn perform_mouse(display_server: &str, params: &Value, takeover: &Arc<TakeoverState>) -> Value {
    let action_type = params["type"].as_str().unwrap_or("click");
    let x = params["x"].as_f64().unwrap_or(0.0).round() as i32;
    let y = params["y"].as_f64().unwrap_or(0.0).round() as i32;
    mark_synthetic_move(takeover, x, y);

    if display_server == "wayland" {
        let status = match action_type {
            "move" => Command::new("ydotool").args(["mousemove", "--absolute", "-x", &x.to_string(), "-y", &y.to_string()]).status(),
            "right_click" => Command::new("ydotool").args(["click", "0xC1"]).status(),
            _ => Command::new("ydotool").args(["click", "0xC0"]).status(),
        };
        return json!({ "ok": status.map(|s| s.success()).unwrap_or(false), "appliedMode": "foreground" });
    }

    let xs = x.to_string();
    let ys = y.to_string();
    let ok = match action_type {
        "move" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys]).status().map(|s| s.success()).unwrap_or(false),
        "click" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "1"]).status().map(|s| s.success()).unwrap_or(false),
        "double_click" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "--repeat", "2", "1"]).status().map(|s| s.success()).unwrap_or(false),
        "triple_click" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "--repeat", "3", "1"]).status().map(|s| s.success()).unwrap_or(false),
        "right_click" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "3"]).status().map(|s| s.success()).unwrap_or(false),
        "middle_click" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "2"]).status().map(|s| s.success()).unwrap_or(false),
        "down" => Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "mousedown", "1"]).status().map(|s| s.success()).unwrap_or(false),
        "up" => Command::new("xdotool").args(["mouseup", "1"]).status().map(|s| s.success()).unwrap_or(false),
        "drag" => {
            let ex = params["endX"].as_f64().unwrap_or(x as f64).round() as i32;
            let ey = params["endY"].as_f64().unwrap_or(y as f64).round() as i32;
            mark_synthetic_move(takeover, ex, ey);
            Command::new("xdotool")
                .args(["mousemove", "--sync", &xs, &ys, "mousedown", "1", "mousemove", "--sync", &ex.to_string(), &ey.to_string(), "mouseup", "1"])
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        }
        "scroll" => {
            let dy = params["deltaY"].as_f64().unwrap_or(-3.0);
            let btn = if dy >= 0.0 { "4" } else { "5" };
            let count = (dy.abs().round() as i32).clamp(1, 20).to_string();
            Command::new("xdotool").args(["mousemove", "--sync", &xs, &ys, "click", "--repeat", &count, btn]).status().map(|s| s.success()).unwrap_or(false)
        }
        _ => false,
    };

    json!({ "ok": ok, "appliedMode": "foreground" })
}

fn map_x11_keysym(key: &str) -> &str {
    match key {
        "Return" | "Enter" => "Return",
        "Tab" => "Tab",
        "Space" | " " => "space",
        "Backspace" => "BackSpace",
        "Delete" => "Delete",
        "Escape" | "Esc" => "Escape",
        "ArrowLeft" | "Left" => "Left",
        "ArrowRight" | "Right" => "Right",
        "ArrowUp" | "Up" => "Up",
        "ArrowDown" | "Down" => "Down",
        "Home" => "Home",
        "End" => "End",
        "PageUp" => "Page_Up",
        "PageDown" => "Page_Down",
        "-" | "Minus" => "minus",
        "=" | "Equal" => "equal",
        "[" | "BracketLeft" => "bracketleft",
        "]" | "BracketRight" => "bracketright",
        "\\" | "Backslash" => "backslash",
        ";" | "Semicolon" => "semicolon",
        "'" | "Quote" => "apostrophe",
        "," | "Comma" => "comma",
        "." | "Period" => "period",
        "/" | "Slash" => "slash",
        "`" | "Backquote" => "grave",
        other => other,
    }
}

fn perform_keyboard(display_server: &str, params: &Value) -> Value {
    let action_type = params["type"].as_str().unwrap_or("press_key");
    if action_type == "type_text" {
        let text = params["text"].as_str().unwrap_or("");
        let ok = if display_server == "wayland" {
            Command::new("wtype").arg(text).status().map(|s| s.success()).unwrap_or(false)
        } else {
            Command::new("xdotool").args(["type", "--delay", "8", "--", text]).status().map(|s| s.success()).unwrap_or(false)
        };
        return json!({ "ok": ok });
    }

    if display_server != "x11" {
        return json!({ "ok": false, "error": "Key combos require X11 xdotool on Linux currently." });
    }

    let raw_key = params["key"].as_str().unwrap_or("Return");
    let keysym = map_x11_keysym(raw_key);
    let mut parts: Vec<String> = Vec::new();
    if let Some(mods) = params["modifiers"].as_array() {
        for m in mods {
            match m.as_str().unwrap_or("").to_lowercase().as_str() {
                "ctrl" | "control" | "cmd" | "command" => parts.push("ctrl".to_string()),
                "alt" | "option" => parts.push("alt".to_string()),
                "shift" => parts.push("shift".to_string()),
                "super" | "meta" | "win" => parts.push("super".to_string()),
                _ => {}
            }
        }
    }
    parts.push(keysym.to_string());
    let combo = parts.join("+");

    let ok = if action_type == "hold_key" {
        let ms = params["duration_ms"].as_u64().unwrap_or(500).clamp(50, 5000);
        let down = Command::new("xdotool").args(["keydown", &combo]).status().map(|s| s.success()).unwrap_or(false);
        thread::sleep(Duration::from_millis(ms));
        let up = Command::new("xdotool").args(["keyup", &combo]).status().map(|s| s.success()).unwrap_or(false);
        down && up
    } else {
        Command::new("xdotool").args(["key", &combo]).status().map(|s| s.success()).unwrap_or(false)
    };

    json!({ "ok": ok })
}

fn start_takeover_watcher(display_server: &'static str, takeover: Arc<TakeoverState>, stdout_lock: Arc<Mutex<()>>) {
    if display_server != "x11" {
        return;
    }
    thread::spawn(move || {
        let mut last = cursor_position_x11().unwrap_or((0, 0));
        loop {
            thread::sleep(Duration::from_millis(50));
            let Some(curr) = cursor_position_x11() else {
                continue;
            };
            if !takeover.enabled.load(Ordering::Relaxed) {
                last = curr;
                continue;
            }
            let suppressed = takeover
                .suppress_until_ms
                .lock()
                .map(|g| now_ms() < *g)
                .unwrap_or(false);
            if suppressed {
                last = curr;
                continue;
            }
            let dx = (curr.0 - last.0) as f64;
            let dy = (curr.1 - last.1) as f64;
            let ex = (curr.0 - takeover.expected_x.load(Ordering::Relaxed)) as f64;
            let ey = (curr.1 - takeover.expected_y.load(Ordering::Relaxed)) as f64;
            if (dx * dx + dy * dy).sqrt() > 14.0 && (ex * ex + ey * ey).sqrt() > 14.0 {
                takeover.enabled.store(false, Ordering::Relaxed);
                write_json_line(&stdout_lock, r#"{"jsonrpc":"2.0","method":"takeover_detected","params":{}}"#);
            }
            last = curr;
        }
    });
}

fn main() {
    let stdin = io::stdin();
    let display_server = detect_display_server();
    let stdout_lock = Arc::new(Mutex::new(()));
    let takeover = Arc::new(TakeoverState {
        enabled: AtomicBool::new(false),
        suppress_until_ms: Mutex::new(0),
        expected_x: AtomicI32::new(0),
        expected_y: AtomicI32::new(0),
    });
    start_takeover_watcher(display_server, Arc::clone(&takeover), Arc::clone(&stdout_lock));

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else { break };
        if line.trim().is_empty() {
            continue;
        }
        let Ok(req) = serde_json::from_str::<RpcRequest>(&line) else {
            respond_error(&stdout_lock, None, "Invalid JSON-RPC request", -32700);
            continue;
        };

        match req.method.as_str() {
            "get_capabilities" => respond(
                &stdout_lock,
                req.id,
                json!({
                    "platform": "linux",
                    "displayServer": display_server,
                    "permissions": {
                        "platform": "linux",
                        "displayServer": display_server,
                        "screenRecording": if display_server == "x11" { "granted" } else { "not_determined" },
                        "accessibility": "granted"
                    },
                    "features": if display_server == "wayland" {
                        vec!["xdg_portal_screencast", "grim", "ydotool", "wtype"]
                    } else {
                        vec!["xrandr", "wmctrl", "maim", "xdotool", "takeover_watch"]
                    }
                }),
            ),
            "request_permissions" => respond(
                &stdout_lock,
                req.id,
                json!({
                    "platform": "linux",
                    "displayServer": display_server,
                    "screenRecording": if display_server == "x11" { "granted" } else { "not_determined" },
                    "accessibility": "granted"
                }),
            ),
            "list_displays" => respond(&stdout_lock, req.id, Value::Array(list_displays(display_server))),
            "list_windows" => respond(&stdout_lock, req.id, Value::Array(list_windows(display_server))),
            "focus_app" => respond(&stdout_lock, req.id, focus_app(display_server, &req.params)),
            "capture" => match capture_screen(display_server, &req.params) {
                Ok(res) => respond(&stdout_lock, req.id, res),
                Err(msg) => respond_error(&stdout_lock, req.id, &msg, -32000),
            },
            "cursor_position" => {
                let (cx, cy) = cursor_position_x11().unwrap_or((0, 0));
                respond(&stdout_lock, req.id, json!({ "x": cx, "y": cy }));
            }
            "get_ax_tree" => respond(
                &stdout_lock,
                req.id,
                json!({ "pid": 0, "appName": "linux", "appId": "linux", "truncated": false, "nodes": [] }),
            ),
            "ax_action" => respond(
                &stdout_lock,
                req.id,
                json!({ "ok": false, "fallbackRecommended": true }),
            ),
            "mouse_action" => respond(&stdout_lock, req.id, perform_mouse(display_server, &req.params, &takeover)),
            "keyboard_action" => respond(&stdout_lock, req.id, perform_keyboard(display_server, &req.params)),
            "set_takeover_watch" => {
                let enabled = req.params["enabled"].as_bool().unwrap_or(false);
                if let Some((cx, cy)) = cursor_position_x11() {
                    takeover.expected_x.store(cx, Ordering::Relaxed);
                    takeover.expected_y.store(cy, Ordering::Relaxed);
                }
                takeover.enabled.store(enabled, Ordering::Relaxed);
                respond(&stdout_lock, req.id, json!({ "ok": true }));
            }
            _ => respond_error(&stdout_lock, req.id, "Method not implemented on this backend", -32601),
        }
    }
}
