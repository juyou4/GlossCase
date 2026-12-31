//! Local, current-user registration only. Browser installation remains a
//! visible, deliberate "Load unpacked" step in Chrome or Edge.
use super::{NAME, ORIGIN};
use anyhow::{bail, ensure, Context, Result};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
};

macro_rules! assets {
    ($($file:literal),+) => { &[$(($file, include_bytes!(concat!("../../../../extension/",$file)) as &[u8])),+] };
}
const FILES: &[(&str, &[u8])] = assets!(
    "manifest.json",
    "shared.js",
    "worker.js",
    "content.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "mark.png"
);

fn config(binary: &Path) -> Value {
    json!({"name":NAME, "description":"GlossCase X reading queue", "path":binary,"type":"stdio","allowed_origins":[ORIGIN]})
}

fn registered_config(file: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(file).ok()?).ok()
}

fn write_owned(file: &Path, bytes: &[u8]) -> Result<()> {
    ensure!(!file.is_symlink(), "文件路径为符号链接，已停止写入");
    if fs::read(file).ok().as_deref() != Some(bytes) {
        fs::write(file, bytes).with_context(|| format!("不能更新 {}", file.display()))?;
    }
    Ok(())
}

fn extract(folder: &Path) -> Result<()> {
    ensure!(!folder.is_symlink(), "扩展目录不能为符号链接");
    if folder.exists() && fs::read_dir(folder)?.next().is_some() {
        let old = registered_config(&folder.join("manifest.json"));
        let ours: Value = serde_json::from_slice(FILES[0].1)?;
        ensure!(
            old.as_ref().is_some_and(|o| o["key"] == ours["key"]),
            "该文件夹已有其他扩展，已保留原文件"
        );
    }
    fs::create_dir_all(folder)?;
    for (name, bytes) in FILES.iter().skip(1).chain(FILES.iter().take(1)) {
        write_owned(&folder.join(name), bytes)?;
    }
    Ok(())
}

#[cfg(windows)]
fn manifest_path(root: &Path, browser: &str) -> Result<PathBuf> {
    Ok(root.join("browser").join(format!("{NAME}-{browser}.json")))
}
#[cfg(not(windows))]
fn manifest_path(_root: &Path, browser: &str) -> Result<PathBuf> {
    #[cfg(target_os = "macos")]
    let base = dirs::home_dir()
        .context("找不到用户目录")?
        .join("Library/Application Support")
        .join(if browser == "chrome" {
            "Google/Chrome"
        } else {
            "Microsoft Edge"
        });
    #[cfg(not(target_os = "macos"))]
    let base = dirs::config_dir()
        .context("找不到用户目录")?
        .join(if browser == "chrome" {
            "google-chrome"
        } else {
            "microsoft-edge"
        });
    Ok(base
        .join("NativeMessagingHosts")
        .join(format!("{NAME}.json")))
}

#[cfg(windows)]
fn registration(browser: &str, file: &Path, action: &str) -> Result<bool> {
    use windows_registry::CURRENT_USER;
    let vendor = if browser == "chrome" {
        r"Google\Chrome"
    } else {
        r"Microsoft\Edge"
    };
    let key = format!(r"Software\{vendor}\NativeMessagingHosts\{NAME}");
    let current = CURRENT_USER
        .open(&key)
        .ok()
        .and_then(|k| k.get_string("").ok());
    let target = file.to_str().context("目录名称无法识别")?;
    let owned = current.as_deref() == Some(target);
    match action {
        "install" => {
            ensure!(
                current.is_none() || owned,
                "浏览器已有另一处同名连接，未覆盖"
            );
            CURRENT_USER.create(&key)?.set_string("", target)?;
            Ok(true)
        }
        "remove" if owned => {
            // Do not recursively delete keys or unrelated values.
            CURRENT_USER.create(&key)?.remove_value("")?;
            Ok(false)
        }
        _ => Ok(owned),
    }
}
#[cfg(not(windows))]
fn registration(_browser: &str, file: &Path, _action: &str) -> Result<bool> {
    Ok(file.is_file())
}

pub fn manage(root: &Path, browser: &str, action: &str) -> Result<Value> {
    ensure!(
        matches!(browser, "chrome" | "edge"),
        "请选择 Chrome 或 Edge"
    );
    ensure!(
        matches!(action, "status" | "install" | "remove"),
        "未知扩展操作"
    );
    let base = root.join("browser");
    let folder = base.join("GlossCase-X");
    let file = manifest_path(root, browser)?;
    let binary = std::env::current_exe()?
        .with_file_name(format!("glosscase-x{}", std::env::consts::EXE_SUFFIX));
    let desired = config(&binary);
    if action != "status" {
        // Test and custom library roots must not change real browser registration.
        ensure!(
            std::env::var_os("GLOSSCASE_DATA_DIR").is_none(),
            "独立测试文库不更改日常浏览器连接"
        );
        ensure!(
            !base.is_symlink() && !file.is_symlink(),
            "连接目录异常，未覆盖"
        );
        if file.exists() {
            let old = registered_config(&file).context("现有连接文件无法识别，未覆盖")?;
            ensure!(
                old["name"] == NAME && old["allowed_origins"] == desired["allowed_origins"],
                "已有其他连接，未覆盖"
            );
        }
        if action == "install" {
            if !binary.is_file() {
                bail!("请先将整个新版 GlossCase 文件夹解压到固定位置，确保本机接收程序在旁边")
            }
            extract(&folder)?;
            fs::create_dir_all(file.parent().context("找不到浏览器目录")?)?;
            write_owned(&file, &serde_json::to_vec_pretty(&desired)?)?;
            registration(browser, &file, action)?;
        } else {
            registration(browser, &file, action)?;
            if file.is_file() {
                fs::remove_file(&file)?;
            }
        }
    }
    let registered = registration(browser, &file, "status")? && file.is_file();
    let prepared = registered
        && binary.is_file()
        && registered_config(&file).as_ref() == Some(&desired)
        && FILES
            .iter()
            .all(|(name, bytes)| fs::read(folder.join(name)).ok().as_deref() == Some(*bytes));
    Ok(json!({"prepared":prepared, "registered":registered, "folder":folder, "browser":browser}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn install_assets_and_native_allowlist_are_consistent() {
        let tmp = tempfile::tempdir().unwrap();
        let folder = tmp.path().join("GlossCase-X");
        extract(&folder).unwrap();
        extract(&folder).unwrap();
        let manifest = registered_config(&folder.join("manifest.json")).unwrap();
        assert_eq!(manifest["version"], "0.5.0");
        assert_eq!(manifest["manifest_version"], 3);
        assert_eq!(config(tmp.path())["allowed_origins"], json!([ORIGIN]));
        assert!(FILES.iter().all(|(f, _)| folder.join(f).is_file()));
        fs::write(folder.join("manifest.json"), b"{}").unwrap();
        assert!(extract(&folder).is_err());
        assert_eq!(fs::read(folder.join("manifest.json")).unwrap(), b"{}");
    }
}
