use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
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

#[derive(Clone)]
struct AxTarget {
    pid: i64,
    path_indices: Vec<usize>,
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
    if display_server == "wayland" {
        if let Ok(out) = Command::new("hyprctl").args(["monitors", "-j"]).output() {
            if out.status.success() {
                if let Ok(Value::Array(arr)) = serde_json::from_slice::<Value>(&out.stdout) {
                    let displays: Vec<Value> = arr
                        .into_iter()
                        .enumerate()
                        .map(|(idx, m)| {
                            let w = m["width"].as_i64().unwrap_or(1920);
                            let h = m["height"].as_i64().unwrap_or(1080);
                            let x = m["x"].as_i64().unwrap_or(0);
                            let y = m["y"].as_i64().unwrap_or(0);
                            let scale = m["scale"].as_f64().unwrap_or(1.0);
                            json!({
                                "id": idx.to_string(),
                                "name": m["name"].as_str().unwrap_or("Display"),
                                "isPrimary": idx == 0,
                                "logicalBounds": { "x": x, "y": y, "width": w, "height": h },
                                "physicalSize": { "width": w, "height": h },
                                "scaleFactor": scale
                            })
                        })
                        .collect();
                    if !displays.is_empty() {
                        return displays;
                    }
                }
            }
        }
        if let Ok(out) = Command::new("swaymsg").args(["-t", "get_outputs"]).output() {
            if out.status.success() {
                if let Ok(Value::Array(arr)) = serde_json::from_slice::<Value>(&out.stdout) {
                    let displays: Vec<Value> = arr
                        .into_iter()
                        .filter(|o| o["active"].as_bool().unwrap_or(false))
                        .enumerate()
                        .map(|(idx, o)| {
                            let rect = &o["rect"];
                            let w = rect["width"].as_i64().unwrap_or(1920);
                            let h = rect["height"].as_i64().unwrap_or(1080);
                            json!({
                                "id": idx.to_string(),
                                "name": o["name"].as_str().unwrap_or("Display"),
                                "isPrimary": o["primary"].as_bool().unwrap_or(idx == 0),
                                "logicalBounds": { "x": rect["x"].as_i64().unwrap_or(0), "y": rect["y"].as_i64().unwrap_or(0), "width": w, "height": h },
                                "physicalSize": { "width": w, "height": h },
                                "scaleFactor": o["scale"].as_f64().unwrap_or(1.0)
                            })
                        })
                        .collect();
                    if !displays.is_empty() {
                        return displays;
                    }
                }
            }
        }
    } else if let Ok(out) = Command::new("xrandr").arg("--query").output() {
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

fn collect_sway_windows(node: &Value, list: &mut Vec<Value>) {
    if node["pid"].as_i64().is_some() && node["type"].as_str() == Some("con") {
        let rect = &node["rect"];
        let w = rect["width"].as_i64().unwrap_or(0);
        let h = rect["height"].as_i64().unwrap_or(0);
        if w >= 20 && h >= 20 {
            let pid = node["pid"].as_i64().unwrap_or(0);
            let app_id = node["app_id"]
                .as_str()
                .or_else(|| node["window_properties"]["class"].as_str())
                .unwrap_or("wayland-app");
            let proc_name = fs::read_to_string(format!("/proc/{}/comm", pid))
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|_| app_id.to_string());
            list.push(json!({
                "windowId": format!("sway:{}", node["id"].as_i64().unwrap_or(0)),
                "pid": pid,
                "appName": proc_name,
                "appId": app_id.to_lowercase(),
                "title": node["name"].as_str().unwrap_or(""),
                "bounds": { "x": rect["x"].as_i64().unwrap_or(0), "y": rect["y"].as_i64().unwrap_or(0), "width": w, "height": h },
                "displayId": "0",
                "isFocused": node["focused"].as_bool().unwrap_or(false),
                "isMinimized": false
            }));
        }
    }
    for key in ["nodes", "floating_nodes"] {
        if let Some(arr) = node[key].as_array() {
            for child in arr {
                collect_sway_windows(child, list);
            }
        }
    }
}

fn list_windows(display_server: &str) -> Vec<Value> {
    if display_server == "wayland" {
        if let Ok(out) = Command::new("hyprctl").args(["clients", "-j"]).output() {
            if out.status.success() {
                if let Ok(Value::Array(arr)) = serde_json::from_slice::<Value>(&out.stdout) {
                    return arr
                        .into_iter()
                        .filter_map(|c| {
                            let pid = c["pid"].as_i64().unwrap_or(0);
                            let at = c["at"].as_array()?;
                            let size = c["size"].as_array()?;
                            let w = size.first()?.as_i64().unwrap_or(0);
                            let h = size.get(1)?.as_i64().unwrap_or(0);
                            if w < 20 || h < 20 {
                                return None;
                            }
                            let class_name = c["class"].as_str().unwrap_or("wayland-app");
                            let proc_name = fs::read_to_string(format!("/proc/{}/comm", pid))
                                .map(|s| s.trim().to_string())
                                .unwrap_or_else(|_| class_name.to_string());
                            Some(json!({
                                "windowId": format!("hypr:{}", c["address"].as_str().unwrap_or("")),
                                "pid": pid,
                                "appName": proc_name,
                                "appId": class_name.to_lowercase(),
                                "title": c["title"].as_str().unwrap_or(""),
                                "bounds": { "x": at.first()?.as_i64().unwrap_or(0), "y": at.get(1)?.as_i64().unwrap_or(0), "width": w, "height": h },
                                "displayId": "0",
                                "isFocused": c["focusHistoryID"].as_i64() == Some(0),
                                "isMinimized": false
                            }))
                        })
                        .collect();
                }
            }
        }
        if let Ok(out) = Command::new("swaymsg").args(["-t", "get_tree"]).output() {
            if out.status.success() {
                if let Ok(tree) = serde_json::from_slice::<Value>(&out.stdout) {
                    let mut list = Vec::new();
                    collect_sway_windows(&tree, &mut list);
                    return list;
                }
            }
        }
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

fn is_valid_hex_or_dec_id(value: &str) -> bool {
    if value.is_empty() || value.len() > 32 {
        return false;
    }
    if let Some(hex) = value.strip_prefix("0x").or_else(|| value.strip_prefix("0X")) {
        !hex.is_empty() && hex.bytes().all(|b| b.is_ascii_hexdigit())
    } else {
        value.bytes().all(|b| b.is_ascii_digit())
    }
}

fn focus_window_by_id(display_server: &str, wid: &str) -> bool {
    if display_server == "wayland" {
        if let Some(addr) = wid.strip_prefix("hypr:") {
            if !is_valid_hex_or_dec_id(addr) {
                return false;
            }
            return Command::new("hyprctl")
                .args(["dispatch", "focuswindow", &format!("address:{}", addr)])
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
        }
        if let Some(cid) = wid.strip_prefix("sway:") {
            let Ok(num) = cid.parse::<u64>() else {
                return false;
            };
            return Command::new("swaymsg")
                .arg(format!("[con_id={}] focus", num))
                .status()
                .map(|s| s.success())
                .unwrap_or(false);
        }
        return false;
    }
    if !is_valid_hex_or_dec_id(wid) {
        return false;
    }
    Command::new("wmctrl")
        .args(["-i", "-a", wid])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn focus_app(display_server: &str, params: &Value) -> Value {
    if let Some(wid) = params["windowId"].as_str() {
        return json!({ "ok": focus_window_by_id(display_server, wid) });
    }
    let windows = list_windows(display_server);
    if let Some(pid) = params["pid"].as_i64() {
        if let Some(win) = windows.iter().find(|w| w["pid"].as_i64() == Some(pid)) {
            if let Some(wid) = win["windowId"].as_str() {
                return json!({ "ok": focus_window_by_id(display_server, wid) });
            }
        }
    }
    if let Some(app_name) = params["appName"].as_str() {
        let q = app_name.to_lowercase();
        if let Some(win) = windows
            .iter()
            .find(|w| w["appName"].as_str().unwrap_or("").to_lowercase().contains(&q))
        {
            if let Some(wid) = win["windowId"].as_str() {
                return json!({ "ok": focus_window_by_id(display_server, wid) });
            }
        }
    }
    json!({ "ok": false })
}

fn capture_screen(display_server: &str, params: &Value) -> Result<Value, String> {
    let base_dir = std::env::var("XDG_RUNTIME_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir().join(format!("flexcrew-cap-{}", std::process::id())));
    let _ = fs::create_dir_all(&base_dir);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&base_dir, fs::Permissions::from_mode(0o700));
    }
    let tmp_path = base_dir
        .join(format!("cap-{}-{}.png", std::process::id(), now_ms()))
        .to_string_lossy()
        .to_string();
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
        } else if let Some(wid) = params["windowId"].as_str() {
            if let Some(win) = list_windows(display_server).into_iter().find(|w| w["windowId"].as_str() == Some(wid)) {
                let b = &win["bounds"];
                let geom = format!(
                    "{},{} {}x{}",
                    b["x"].as_i64().unwrap_or(0),
                    b["y"].as_i64().unwrap_or(0),
                    b["width"].as_i64().unwrap_or(400).max(1),
                    b["height"].as_i64().unwrap_or(300).max(1)
                );
                bounds = b.clone();
                window_meta = win;
                captured = Command::new("grim").args(["-g", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
            }
        } else {
            if let Some(d) = list_displays(display_server).into_iter().next() {
                bounds = d["logicalBounds"].clone();
            }
            captured = Command::new("grim").arg(&tmp_path).status().map(|s| s.success()).unwrap_or(false);
        }
    } else if target == "region" && params["region"].is_object() {
        let rx = params["region"]["x"].as_i64().unwrap_or(0);
        let ry = params["region"]["y"].as_i64().unwrap_or(0);
        let rw = params["region"]["width"].as_i64().unwrap_or(400).max(1);
        let rh = params["region"]["height"].as_i64().unwrap_or(300).max(1);
        bounds = json!({ "x": rx, "y": ry, "width": rw, "height": rh });
        let geom = format!("{}x{}+{}+{}", rw, rh, rx, ry);
        captured = Command::new("maim").args(["-g", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false)
            || Command::new("import").args(["-window", "root", "-crop", &geom, &tmp_path]).status().map(|s| s.success()).unwrap_or(false);
    } else if let Some(wid) = params["windowId"].as_str() {
        if !is_valid_hex_or_dec_id(wid) {
            return Err("Invalid windowId".to_string());
        }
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

fn cursor_position(display_server: &str) -> Option<(i32, i32)> {
    if display_server == "wayland" {
        let out = Command::new("hyprctl").arg("cursorpos").output().ok()?;
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            if let Some((xs, ys)) = text.trim().split_once(',') {
                if let (Ok(x), Ok(y)) = (xs.trim().parse::<i32>(), ys.trim().parse::<i32>()) {
                    return Some((x, y));
                }
            }
        }
        return None;
    }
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

fn perform_mouse_wayland(action_type: &str, x: i32, y: i32, params: &Value, takeover: &Arc<TakeoverState>) -> bool {
    let xs = x.to_string();
    let ys = y.to_string();
    let move_abs = || {
        Command::new("ydotool")
            .args(["mousemove", "--absolute", "-x", &xs, "-y", &ys])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    };
    match action_type {
        "move" => move_abs(),
        "click" => move_abs() && Command::new("ydotool").args(["click", "0xC0"]).status().map(|s| s.success()).unwrap_or(false),
        "double_click" => move_abs() && Command::new("ydotool").args(["click", "--repeat", "2", "0xC0"]).status().map(|s| s.success()).unwrap_or(false),
        "triple_click" => move_abs() && Command::new("ydotool").args(["click", "--repeat", "3", "0xC0"]).status().map(|s| s.success()).unwrap_or(false),
        "right_click" => move_abs() && Command::new("ydotool").args(["click", "0xC1"]).status().map(|s| s.success()).unwrap_or(false),
        "middle_click" => move_abs() && Command::new("ydotool").args(["click", "0xC2"]).status().map(|s| s.success()).unwrap_or(false),
        "down" => move_abs() && Command::new("ydotool").args(["click", "0x40"]).status().map(|s| s.success()).unwrap_or(false),
        "up" => Command::new("ydotool").args(["click", "0x80"]).status().map(|s| s.success()).unwrap_or(false),
        "drag" => {
            let ex = params["endX"].as_f64().unwrap_or(x as f64).round() as i32;
            let ey = params["endY"].as_f64().unwrap_or(y as f64).round() as i32;
            mark_synthetic_move(takeover, ex, ey);
            move_abs()
                && Command::new("ydotool").args(["click", "0x40"]).status().map(|s| s.success()).unwrap_or(false)
                && Command::new("ydotool").args(["mousemove", "--absolute", "-x", &ex.to_string(), "-y", &ey.to_string()]).status().map(|s| s.success()).unwrap_or(false)
                && Command::new("ydotool").args(["click", "0x80"]).status().map(|s| s.success()).unwrap_or(false)
        }
        "scroll" => {
            let dy = (params["deltaY"].as_f64().unwrap_or(-3.0).round() as i32).to_string();
            move_abs() && Command::new("ydotool").args(["mousemove", "--wheel", "--", "0", &dy]).status().map(|s| s.success()).unwrap_or(false)
        }
        _ => false,
    }
}

fn perform_mouse(display_server: &str, params: &Value, takeover: &Arc<TakeoverState>) -> Value {
    let action_type = params["type"].as_str().unwrap_or("click");
    let x = params["x"].as_f64().unwrap_or(0.0).round() as i32;
    let y = params["y"].as_f64().unwrap_or(0.0).round() as i32;
    mark_synthetic_move(takeover, x, y);

    if display_server == "wayland" {
        let ok = perform_mouse_wayland(action_type, x, y, params, takeover);
        return json!({ "ok": ok, "appliedMode": "foreground" });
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

fn perform_keyboard_wayland(action_type: &str, keysym: &str, mods: &[String], duration_ms: u64) -> bool {
    let mut args: Vec<String> = Vec::new();
    for m in mods {
        args.push("-M".to_string());
        args.push(match m.as_str() {
            "super" => "logo".to_string(),
            other => other.to_string(),
        });
    }
    if action_type == "hold_key" {
        let mut down_args = args.clone();
        down_args.push("-P".to_string());
        down_args.push(keysym.to_string());
        let ok_down = Command::new("wtype").args(&down_args).status().map(|s| s.success()).unwrap_or(false);
        thread::sleep(Duration::from_millis(duration_ms));
        let mut up_args: Vec<String> = Vec::new();
        up_args.push("-p".to_string());
        up_args.push(keysym.to_string());
        for m in mods {
            up_args.push("-m".to_string());
            up_args.push(match m.as_str() {
                "super" => "logo".to_string(),
                other => other.to_string(),
            });
        }
        let ok_up = Command::new("wtype").args(&up_args).status().map(|s| s.success()).unwrap_or(false);
        return ok_down && ok_up;
    }
    args.push("-k".to_string());
    args.push(keysym.to_string());
    Command::new("wtype").args(&args).status().map(|s| s.success()).unwrap_or(false)
}

fn perform_keyboard(display_server: &str, params: &Value) -> Value {
    let action_type = params["type"].as_str().unwrap_or("press_key");
    if action_type == "type_text" {
        let text = params["text"].as_str().unwrap_or("");
        let ok = if display_server == "wayland" {
            Command::new("wtype").args(["--", text]).status().map(|s| s.success()).unwrap_or(false)
        } else {
            Command::new("xdotool").args(["type", "--delay", "8", "--", text]).status().map(|s| s.success()).unwrap_or(false)
        };
        return json!({ "ok": ok });
    }

    let raw_key = params["key"].as_str().unwrap_or("Return");
    let keysym = map_x11_keysym(raw_key);
    if keysym.is_empty() || keysym.len() > 64 || !keysym.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return json!({ "ok": false, "error": "Invalid key name" });
    }
    let mut mods: Vec<String> = Vec::new();
    if let Some(arr) = params["modifiers"].as_array() {
        for m in arr {
            match m.as_str().unwrap_or("").to_lowercase().as_str() {
                "ctrl" | "control" | "cmd" | "command" => mods.push("ctrl".to_string()),
                "alt" | "option" => mods.push("alt".to_string()),
                "shift" => mods.push("shift".to_string()),
                "super" | "meta" | "win" => mods.push("super".to_string()),
                _ => {}
            }
        }
    }
    let duration_ms = params["duration_ms"].as_u64().unwrap_or(500).clamp(50, 5000);

    if display_server == "wayland" {
        return json!({ "ok": perform_keyboard_wayland(action_type, keysym, &mods, duration_ms) });
    }

    let mut parts = mods;
    parts.push(keysym.to_string());
    let combo = parts.join("+");

    let ok = if action_type == "hold_key" {
        let down = Command::new("xdotool").args(["keydown", "--", &combo]).status().map(|s| s.success()).unwrap_or(false);
        thread::sleep(Duration::from_millis(duration_ms));
        let up = Command::new("xdotool").args(["keyup", "--", &combo]).status().map(|s| s.success()).unwrap_or(false);
        down && up
    } else {
        Command::new("xdotool").args(["key", "--", &combo]).status().map(|s| s.success()).unwrap_or(false)
    };

    json!({ "ok": ok })
}

const ATSPI_INSPECT_PY: &str = r#"
import json, sys
try:
    import gi
    gi.require_version('Atspi', '2.0')
    from gi.repository import Atspi
except Exception:
    print(json.dumps({"pid": 0, "appName": "linux", "appId": "linux", "truncated": False, "nodes": []}))
    sys.exit(0)

pid = int(sys.argv[1])
max_depth = int(sys.argv[2])
max_nodes = int(sys.argv[3])
filter_role = sys.argv[4].lower() if len(sys.argv) > 4 and sys.argv[4] else None

desktop = Atspi.get_desktop(0)
target_app = None
for i in range(desktop.get_child_count()):
    app = desktop.get_child_at_index(i)
    if app and app.get_process_id() == pid:
        target_app = app
        break

if not target_app:
    print(json.dumps({"pid": pid, "appName": "linux", "appId": "linux", "truncated": False, "nodes": []}))
    sys.exit(0)

nodes = []
truncated = False

def walk(node, depth, path):
    global truncated
    if len(nodes) >= max_nodes:
        truncated = True
        return
    if depth > max_depth or node is None:
        return
    role = node.get_role_name() or "unknown"
    name = node.get_name() or ""
    if not filter_role or filter_role in role.lower():
        bounds = None
        try:
            comp = node.get_component_iface()
            if comp:
                ext = comp.get_extents(Atspi.CoordType.SCREEN)
                if ext.width > 0 and ext.height > 0:
                    bounds = {"x": ext.x, "y": ext.y, "width": ext.width, "height": ext.height}
        except Exception:
            pass
        states = node.get_state_set()
        nodes.append({
            "path": path,
            "role": role,
            "title": name or None,
            "enabled": states.contains(Atspi.StateType.ENABLED),
            "focused": states.contains(Atspi.StateType.FOCUSED),
            "bounds": bounds,
        })
    for idx in range(node.get_child_count()):
        if len(nodes) >= max_nodes:
            truncated = True
            break
        walk(node.get_child_at_index(idx), depth + 1, path + [idx])

walk(target_app, 0, [])
app_name = target_app.get_name() or "linux"
print(json.dumps({"pid": pid, "appName": app_name, "appId": app_name.lower(), "truncated": truncated, "nodes": nodes}))
"#;

const ATSPI_ACT_PY: &str = r#"
import json, sys
try:
    import gi
    gi.require_version('Atspi', '2.0')
    from gi.repository import Atspi
except Exception:
    print(json.dumps({"ok": False, "fallbackRecommended": True}))
    sys.exit(0)

pid = int(sys.argv[1])
path = json.loads(sys.argv[2])
action = sys.argv[3]
value = sys.argv[4] if len(sys.argv) > 4 else ""

desktop = Atspi.get_desktop(0)
node = None
for i in range(desktop.get_child_count()):
    app = desktop.get_child_at_index(i)
    if app and app.get_process_id() == pid:
        node = app
        break

if node is None:
    print(json.dumps({"ok": False, "fallbackRecommended": True, "error": "Application not found in AT-SPI2"}))
    sys.exit(0)

for idx in path:
    node = node.get_child_at_index(idx)
    if node is None:
        print(json.dumps({"ok": False, "fallbackRecommended": True, "error": "Element no longer exists"}))
        sys.exit(0)

if action == "focus":
    comp = node.get_component_iface()
    ok = bool(comp and comp.grab_focus())
    print(json.dumps({"ok": ok, "fallbackRecommended": not ok}))
elif action == "set_value":
    if node.get_role() == Atspi.Role.PASSWORD_TEXT:
        print(json.dumps({"ok": False, "blockedSecureField": True, "error": "Refusing to set value on a password field"}))
        sys.exit(0)
    ed = node.get_editable_text_iface()
    if ed:
        text_iface = node.get_text_iface()
        if text_iface:
            ed.delete_text(0, text_iface.get_character_count())
        ok = bool(ed.insert_text(0, value, len(value)))
        print(json.dumps({"ok": ok, "fallbackRecommended": not ok}))
    else:
        print(json.dumps({"ok": False, "fallbackRecommended": True}))
else:
    act = node.get_action_iface()
    if act and act.get_n_actions() > 0:
        ok = bool(act.do_action(0))
        print(json.dumps({"ok": ok, "fallbackRecommended": not ok}))
    else:
        print(json.dumps({"ok": False, "fallbackRecommended": True}))
"#;

fn inspect_ax_tree(params: &Value, ax_refs: &Arc<Mutex<HashMap<String, AxTarget>>>) -> Value {
    let pid = params["pid"].as_i64().unwrap_or(0);
    let max_depth = params["maxDepth"].as_i64().unwrap_or(14);
    let max_nodes = params["maxNodes"].as_i64().unwrap_or(350);
    let filter_role = params["filterRole"].as_str().unwrap_or("");
    if pid <= 0 {
        return json!({ "pid": 0, "appName": "linux", "appId": "linux", "truncated": false, "nodes": [] });
    }
    let Ok(out) = Command::new("python3")
        .args([
            "-c",
            ATSPI_INSPECT_PY,
            &pid.to_string(),
            &max_depth.to_string(),
            &max_nodes.to_string(),
            filter_role,
        ])
        .output()
    else {
        return json!({ "pid": pid, "appName": "linux", "appId": "linux", "truncated": false, "nodes": [] });
    };
    let Ok(mut parsed) = serde_json::from_slice::<Value>(&out.stdout) else {
        return json!({ "pid": pid, "appName": "linux", "appId": "linux", "truncated": false, "nodes": [] });
    };

    if let Ok(mut refs) = ax_refs.lock() {
        refs.clear();
        if let Some(arr) = parsed["nodes"].as_array_mut() {
            for (idx, n) in arr.iter_mut().enumerate() {
                let ref_id = format!("ax-{}", idx + 1);
                let path_indices: Vec<usize> = n["path"]
                    .as_array()
                    .map(|p| p.iter().filter_map(|v| v.as_u64().map(|x| x as usize)).collect())
                    .unwrap_or_default();
                refs.insert(ref_id.clone(), AxTarget { pid, path_indices });
                if let Some(obj) = n.as_object_mut() {
                    obj.remove("path");
                    obj.insert("refId".to_string(), Value::String(ref_id));
                }
            }
        }
    }
    parsed
}

fn perform_ax_action(params: &Value, ax_refs: &Arc<Mutex<HashMap<String, AxTarget>>>) -> Value {
    let ref_id = params["refId"].as_str().unwrap_or("");
    let action = params["action"].as_str().unwrap_or("press");
    let value = params["value"].as_str().unwrap_or("");

    let target = ax_refs.lock().ok().and_then(|r| r.get(ref_id).cloned());
    let Some(t) = target else {
        return json!({ "ok": false, "fallbackRecommended": true, "error": "Unknown refId; re-run inspect_tree." });
    };
    let path_json = serde_json::to_string(&t.path_indices).unwrap_or_else(|_| "[]".to_string());
    let Ok(out) = Command::new("python3")
        .args(["-c", ATSPI_ACT_PY, &t.pid.to_string(), &path_json, action, value])
        .output()
    else {
        return json!({ "ok": false, "fallbackRecommended": true });
    };
    serde_json::from_slice(&out.stdout).unwrap_or_else(|_| json!({ "ok": false, "fallbackRecommended": true }))
}

fn start_takeover_watcher(display_server: &'static str, takeover: Arc<TakeoverState>, stdout_lock: Arc<Mutex<()>>) {
    thread::spawn(move || {
        let mut last = cursor_position(display_server);
        loop {
            thread::sleep(Duration::from_millis(50));
            let Some(curr) = cursor_position(display_server) else {
                continue;
            };
            let Some(prev) = last else {
                last = Some(curr);
                continue;
            };
            if !takeover.enabled.load(Ordering::Relaxed) {
                last = Some(curr);
                continue;
            }
            let suppressed = takeover
                .suppress_until_ms
                .lock()
                .map(|g| now_ms() < *g)
                .unwrap_or(false);
            if suppressed {
                last = Some(curr);
                continue;
            }
            let dx = (curr.0 - prev.0) as f64;
            let dy = (curr.1 - prev.1) as f64;
            let ex = (curr.0 - takeover.expected_x.load(Ordering::Relaxed)) as f64;
            let ey = (curr.1 - takeover.expected_y.load(Ordering::Relaxed)) as f64;
            if (dx * dx + dy * dy).sqrt() > 14.0 && (ex * ex + ey * ey).sqrt() > 14.0 {
                takeover.enabled.store(false, Ordering::Relaxed);
                write_json_line(&stdout_lock, r#"{"jsonrpc":"2.0","method":"takeover_detected","params":{}}"#);
            }
            last = Some(curr);
        }
    });
}

fn main() {
    let stdin = io::stdin();
    let display_server = detect_display_server();
    let stdout_lock = Arc::new(Mutex::new(()));
    let ax_refs: Arc<Mutex<HashMap<String, AxTarget>>> = Arc::new(Mutex::new(HashMap::new()));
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
                        vec!["xdg_portal_screencast", "grim", "ydotool", "wtype", "atspi2", "takeover_watch"]
                    } else {
                        vec!["xrandr", "wmctrl", "maim", "xdotool", "atspi2", "takeover_watch"]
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
                let (cx, cy) = cursor_position(display_server).unwrap_or((0, 0));
                respond(&stdout_lock, req.id, json!({ "x": cx, "y": cy }));
            }
            "get_ax_tree" => respond(&stdout_lock, req.id, inspect_ax_tree(&req.params, &ax_refs)),
            "ax_action" => respond(&stdout_lock, req.id, perform_ax_action(&req.params, &ax_refs)),
            "mouse_action" => respond(&stdout_lock, req.id, perform_mouse(display_server, &req.params, &takeover)),
            "keyboard_action" => respond(&stdout_lock, req.id, perform_keyboard(display_server, &req.params)),
            "set_takeover_watch" => {
                let enabled = req.params["enabled"].as_bool().unwrap_or(false);
                if let Some((cx, cy)) = cursor_position(display_server) {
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
