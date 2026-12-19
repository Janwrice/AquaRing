#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod tank;
use std::sync::Mutex;
use tank::{Frame, Tank};
use tauri::Manager;

#[tauri::command]
fn advance(
    tank: tauri::State<'_, Mutex<Tank>>,
    dt: f32,
    held: u8,
    taps: u8,
    restart: bool,
) -> Result<Frame, String> {
    let mut game = tank
        .lock()
        .map_err(|_| "水箱状态异常，请重新启动游戏".to_owned())?;
    if restart {
        *game = Tank::new();
    }
    Ok(game.advance(dt, held, taps))
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // Leave room for the taskbar and the native window frame, including
            // on laptop screens set to 125% or 150% scaling.
            if let Some(window) = app.get_webview_window("main") {
                if let (Ok(Some(monitor)), Ok(outer), Ok(inner)) = (
                    window.current_monitor(),
                    window.outer_size(),
                    window.inner_size(),
                ) {
                    let area = monitor.work_area().size;
                    let max_width = area
                        .width
                        .saturating_sub(outer.width.saturating_sub(inner.width) + 24);
                    let max_height = area
                        .height
                        .saturating_sub(outer.height.saturating_sub(inner.height) + 24);
                    let scale = (max_width as f64 / inner.width as f64)
                        .min(max_height as f64 / inner.height as f64);
                    if scale < 1. && scale > 0. {
                        let _ = window.set_size(tauri::PhysicalSize::new(
                            (inner.width as f64 * scale) as u32,
                            (inner.height as f64 * scale) as u32,
                        ));
                        let _ = window.center();
                    }
                }
                window.show()?;
            }
            Ok(())
        })
        .manage(Mutex::new(Tank::new()))
        .invoke_handler(tauri::generate_handler![advance])
        .run(tauri::generate_context!())
        .expect("无法启动 Aqua Ring");
}
