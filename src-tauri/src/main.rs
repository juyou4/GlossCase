#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use glosscase_core::{address, browser, default_dir};
use serde_json::Value;
use std::path::PathBuf;
use tauri::Emitter;

#[tauri::command]
async fn library(op: String, args: Value) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = default_dir().map_err(|e| e.to_string())?;
        glosscase_core::run(&root, &op, &args).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_article(url: String) -> Result<(), String> {
    let address = address::normalize(&url).map_err(|e| e.to_string())?;
    let link = match address.status_id {
        Some(id) => format!("https://fxtwitter.com/i/status/{id}"),
        None => address.link,
    };
    open::that_detached(link).map_err(|_| "无法打开默认浏览器".to_string())
}
fn safe_file(name: &str) -> String {
    let s = name
        .chars()
        .filter(|c| !c.is_control() && !r#"\/:*?"<>|"#.contains(*c))
        .take(64)
        .collect::<String>();
    let s = s.trim_matches([' ', '.']);
    if s.is_empty() {
        "GlossCase".to_owned()
    } else {
        s.to_owned()
    }
}
async fn destination(name: &str, ext: &str) -> Option<PathBuf> {
    let file = rfd::AsyncFileDialog::new()
        .set_file_name(format!("{}.{ext}", safe_file(name)))
        .add_filter(ext, &[ext])
        .save_file()
        .await?;
    let mut path = file.path().to_path_buf();
    if !path
        .extension()
        .is_some_and(|v| v.eq_ignore_ascii_case(ext))
    {
        path.set_extension(ext);
    }
    Some(path)
}
#[tauri::command]
async fn save_text(name: String, ext: String, text: String) -> Result<bool, String> {
    if !matches!(ext.as_str(), "html" | "md" | "opml") {
        return Err("未知导出类型".into());
    }
    let Some(path) = destination(&name, &ext).await else {
        return Ok(false);
    };
    std::fs::write(path, text).map_err(|e| e.to_string())?;
    Ok(true)
}
#[tauri::command]
async fn backup() -> Result<bool, String> {
    let Some(path) = destination("GlossCase-backup", "sqlite3").await else {
        return Ok(false);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let root = default_dir().map_err(|e| e.to_string())?;
        glosscase_core::backup_to(&root, &path).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn x_extension(action: String, browser_name: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = default_dir().map_err(|e| e.to_string())?;
        let reveal = action == "reveal";
        let info = browser::setup::manage(
            &root,
            &browser_name,
            if reveal { "status" } else { &action },
        )
        .map_err(|e| format!("{e:#}"))?;
        if reveal {
            if info["prepared"] != true {
                return Err("请先准备本机连接".to_owned());
            }
            open::that_detached(root.join("browser").join("GlossCase-X"))
                .map_err(|_| "无法打开扩展目录".to_owned())?;
        }
        Ok(info)
    })
    .await
    .map_err(|e| e.to_string())?
}

// Check only the post-commit marker, never the full library or an X page.
// This thread belongs to the desktop process and stops when the window exits.
fn watch_captures(handle: tauri::AppHandle) {
    let Ok(root) = default_dir() else { return };
    let marker = root.join(browser::SIGNAL);
    let modified = move || std::fs::metadata(&marker).and_then(|f| f.modified()).ok();
    let mut last = modified();
    let _ = std::thread::Builder::new()
        .name("capture-notices".into())
        .spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_millis(850));
            let current = modified();
            if current.is_some() && current != last {
                let _ = handle.emit("glosscase-x-capture", ());
            }
            last = current;
        });
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            watch_captures(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library,
            open_article,
            save_text,
            backup,
            x_extension
        ])
        .run(tauri::generate_context!())
        .expect("GlossCase 启动失败");
}
