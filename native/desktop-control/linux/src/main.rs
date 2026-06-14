use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::env;
use std::io::{self, BufRead, Write};
use std::process::Command;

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

fn detect_display_server() -> &'static str {
    if env::var("WAYLAND_DISPLAY").is_ok()
        || env::var("XDG_SESSION_TYPE").map(|v| v == "wayland").unwrap_or(false)
    {
        "wayland"
    } else {
        "x11"
    }
}

fn respond(id: Option<Value>, result: Value) {
    let payload = RpcResponse {
        jsonrpc: "2.0",
        id,
        result: Some(result),
        error: None,
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{}", line);
        let _ = out.flush();
    }
}

fn respond_error(id: Option<Value>, message: &str, code: i32) {
    let payload = RpcResponse {
        jsonrpc: "2.0",
        id,
        result: None,
        error: Some(json!({ "code": code, "message": message })),
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        let mut out = io::stdout().lock();
        let _ = writeln!(out, "{}", line);
        let _ = out.flush();
    }
}

fn main() {
    let stdin = io::stdin();
    let display_server = detect_display_server();

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else { break };
        if line.trim().is_empty() {
            continue;
        }
        let Ok(req) = serde_json::from_str::<RpcRequest>(&line) else {
            respond_error(None, "Invalid JSON-RPC request", -32700);
            continue;
        };

        match req.method.as_str() {
            "get_capabilities" => respond(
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
                        vec!["xdg_portal_screencast", "xdg_portal_remotedesktop", "libei", "atspi2"]
                    } else {
                        vec!["x11_xshm", "xtest", "atspi2"]
                    }
                }),
            ),
            "request_permissions" => respond(
                req.id,
                json!({
                    "platform": "linux",
                    "displayServer": display_server,
                    "screenRecording": if display_server == "x11" { "granted" } else { "not_determined" },
                    "accessibility": "granted"
                }),
            ),
            "list_displays" => respond(
                req.id,
                json!([{
                    "id": "0",
                    "name": "Primary Display",
                    "isPrimary": true,
                    "logicalBounds": { "x": 0, "y": 0, "width": 1920, "height": 1080 },
                    "physicalSize": { "width": 1920, "height": 1080 },
                    "scaleFactor": 1.0
                }]),
            ),
            "list_windows" => respond(req.id, json!([])),
            "get_ax_tree" => respond(
                req.id,
                json!({ "pid": 0, "appName": "linux", "appId": "linux", "truncated": false, "nodes": [] }),
            ),
            "ax_action" => respond(req.id, json!({ "ok": false, "fallbackRecommended": true })),
            "mouse_action" => {
                if display_server == "x11" {
                    let x = req.params["x"].as_f64().unwrap_or(0.0) as i32;
                    let y = req.params["y"].as_f64().unwrap_or(0.0) as i32;
                    let _ = Command::new("xdotool")
                        .args(["mousemove", &x.to_string(), &y.to_string(), "click", "1"])
                        .status();
                }
                respond(req.id, json!({ "ok": true, "appliedMode": "foreground" }));
            }
            "keyboard_action" => {
                if display_server == "x11" && req.params["type"] == "type_text" {
                    if let Some(text) = req.params["text"].as_str() {
                        let _ = Command::new("xdotool").args(["type", "--", text]).status();
                    }
                }
                respond(req.id, json!({ "ok": true }));
            }
            "set_takeover_watch" => respond(req.id, json!({ "ok": true })),
            _ => respond_error(req.id, "Method not implemented on this backend", -32601),
        }
    }
}
