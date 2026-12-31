//! One-way, user-initiated capture. There is no web server or generic library RPC here.
use crate::{address, cut, db, get};
use anyhow::{ensure, Result};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};

pub mod setup;
pub const NAME: &str = "org.glosscase.x";
pub const ORIGIN: &str = "chrome-extension://hfcgojkgjbljliggkicbjmgcfbbnbggi/";
pub const SIGNAL: &str = "x-capture.signal";
const MAX_FRAME: usize = 256 * 1024;

fn valid_user(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 15
        && name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
}
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 28 && id.bytes().all(|c| c.is_ascii_digit())
}

// Limit browser writes to a single well-formed X permalink. The extension
// cannot request a URL fetch or supply an arbitrary source, folder or stage.
fn capture_entry(msg: &Value) -> Result<(Value, &'static str)> {
    let source = match get(msg, "via") {
        "bookmark" => "X 书签",
        "button" => "X · 手动添加",
        _ => anyhow::bail!("invalid mode"),
    };
    let raw = get(msg, "url");
    let url = address::checked(raw)?;
    ensure!(
        url.scheme() == "https"
            && url.port().is_none()
            && matches!(
                url.host_str(),
                Some(
                    "x.com"
                        | "www.x.com"
                        | "twitter.com"
                        | "www.twitter.com"
                        | "mobile.twitter.com"
                        | "mobile.x.com"
                )
            ),
        "invalid host"
    );
    let path: Vec<_> = url
        .path()
        .trim_start_matches('/')
        .trim_end_matches('/')
        .split('/')
        .collect();
    let (user, id) = match path.as_slice() {
        [user, "status" | "statuses" | "article" | "articles", id] => (*user, *id),
        ["i", "web", "status", id] => ("i", *id),
        _ => anyhow::bail!("invalid permalink"),
    };
    ensure!(valid_user(user) && valid_id(id), "invalid permalink");
    let normalized = address::normalize(raw)?;
    let mut title = get(msg, "title")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let body = get(msg, "body");
    let summary = get(msg, "summary");
    ensure!(
        body.chars().count() <= 50_000
            && !body.contains('\0')
            && !summary.contains('\0')
            && !title.contains('\0'),
        "invalid text"
    );
    if title.is_empty() {
        title = if user == "i" {
            format!("X · {id}")
        } else {
            format!("@{user} · {id}")
        };
    }
    let author = get(msg, "author").trim_start_matches('@');
    let site = if valid_user(author) {
        format!("X · @{author}")
    } else if user != "i" {
        format!("X · @{user}")
    } else {
        "X".into()
    };
    Ok((
        json!({"url":normalized.link, "title":cut(&title,180), "site":site,"body":body,"summary":cut(summary,620),"article":msg["article"]==true||normalized.kind=="article"}),
        source,
    ))
}

pub fn handle(root: &Path, message: &Value) -> Value {
    if message["v"] != 1 {
        return json!({"status":"invalid"});
    }
    match get(message, "op") {
        "ping" => {
            json!({"status":"ready","v":1,"custom":std::env::var_os("GLOSSCASE_DATA_DIR").is_some_and(|v| !v.is_empty())})
        }
        "capture" => {
            let Ok((entry, source)) = capture_entry(message) else {
                return json!({"status":"invalid"});
            };
            let result = db::connect(root).and_then(|mut db| db::ingest_x(&mut db, entry, source));
            let Ok(saved) = result else {
                return json!({"status":"failed"});
            };
            if saved["trashed"] == true {
                return json!({"status":"trash"});
            }
            if saved["ids"].as_array().is_none_or(Vec::is_empty) {
                return json!({"status":"invalid"});
            }
            // The host exits immediately. Notify an already-running desktop
            // via a small marker after the SQLite transaction commits.
            let path = root.join(SIGNAL);
            if !path.is_symlink() {
                let _ = fs::write(
                    path,
                    chrono::Utc::now()
                        .timestamp_nanos_opt()
                        .unwrap_or_default()
                        .to_le_bytes(),
                );
            }
            let status = if saved["archived"] == 1 {
                "archived"
            } else if saved["enqueued"] == 1 {
                "added"
            } else {
                "existing"
            };
            json!({"status":status})
        }
        _ => json!({"status":"invalid"}),
    }
}

// runtime.sendNativeMessage launches one short-lived process per request.
pub fn serve(
    root: &Path,
    origin: &str,
    mut input: impl Read,
    mut output: impl Write,
) -> Result<()> {
    ensure!(origin == ORIGIN, "unexpected browser extension");
    let mut header = [0u8; 4];
    input.read_exact(&mut header)?;
    let size = u32::from_ne_bytes(header) as usize;
    ensure!((1..=MAX_FRAME).contains(&size), "invalid message size");
    let mut payload = vec![0u8; size];
    input.read_exact(&mut payload)?;
    let reply = match serde_json::from_slice::<Value>(&payload) {
        Ok(msg) => handle(root, &msg),
        Err(_) => json!({"status":"invalid"}),
    };
    let bytes = serde_json::to_vec(&reply)?;
    output.write_all(&(bytes.len() as u32).to_ne_bytes())?;
    output.write_all(&bytes)?;
    output.flush()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::run;
    fn capture() -> Value {
        json!({"v":1,"op":"capture","via":"bookmark","url":"https://x.com/someone/status/1789987654321001234?s=20","title":"一篇文章","body":"正文 https://github.com/a/b"})
    }

    #[test]
    fn native_messaging_one_request_no_generic_rpc_or_data_access() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut out = vec![];
        let mut input = vec![];
        for msg in [json!({"op":"ping","v":1}), capture()] {
            let body = serde_json::to_vec(&msg).unwrap();
            input.extend((body.len() as u32).to_ne_bytes());
            input.extend(body);
        }
        assert!(serve(root, "chrome-extension://wrong/", &input[..], &mut out).is_err());
        assert!(serve(root, ORIGIN, &u32::MAX.to_ne_bytes()[..], &mut out).is_err());
        assert!(serve(root, ORIGIN, &input[..6], &mut out).is_err());
        assert!(out.is_empty());
        serve(root, ORIGIN, &input[..], &mut out).unwrap();
        assert_eq!(
            u32::from_ne_bytes(out[..4].try_into().unwrap()) as usize,
            out.len() - 4
        );
        assert_eq!(
            serde_json::from_slice::<Value>(&out[4..]).unwrap(),
            handle(root, &json!({"op":"ping","v":1}))
        );
        for op in [
            "get",
            "list",
            "backup",
            "fetch",
            "change",
            "add",
            "subscribe",
            "note",
        ] {
            assert_eq!(
                handle(root, &json!({"v":1,"op":op,"id":1})),
                json!({"status":"invalid"})
            );
        }
        assert_eq!(fs::read_dir(root).unwrap().count(), 0);
    }
    #[test]
    fn reject_foreign_hosts_profiles_and_oversized_text_before_opening_database() {
        let dir = tempfile::tempdir().unwrap();
        for url in [
            "https://github.com/openai/symphony",
            "https://x.com.example.org/i/status/1",
            "https://x.com/i/bookmarks",
            "https://x.com/alice",
            "https://x.com/name/status/abc",
            "https://x.com/messages/1234",
            "https://user@x.com/name/status/8",
            "https://x.com:444/u/status/9",
            "http://x.com/u/status/9",
            "https://x.com/i/article/3/other",
            "https://api.x.com/u/status/7",
        ] {
            let mut m = capture();
            m["url"] = url.into();
            assert_eq!(handle(dir.path(), &m)["status"], "invalid", "{url}");
        }
        let mut m = capture();
        m["body"] = "字".repeat(50001).into();
        assert_eq!(handle(dir.path(), &m)["status"], "invalid");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }
    #[test]
    fn capture_is_deduplicated_and_respects_archive_edits_trash_and_folder() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let go = |op: &str, p: Value| run(root, op, &p).unwrap();
        let mut msg = capture();
        msg["folder"] = "ignored".into();
        msg["star"] = true.into();
        assert_eq!(handle(root, &msg)["status"], "added");
        let doc = go("get", json!({"id":1}));
        assert_eq!(
            doc["url"],
            "https://x.com/someone/status/1789987654321001234"
        );
        assert_eq!(doc["queued"], true);
        assert_eq!(doc["star"], false);
        assert_eq!(doc["folder"], "");
        assert_eq!(doc["site"], "X · @someone");
        assert_eq!(doc["body"], msg["body"]);
        assert!(root.join(SIGNAL).exists());
        go(
            "change",
            json!({"id":1,"folder":"研究","title":"编辑标题","star":true,"progress":44}),
        );
        go("note", json!({"id":1,"quote":"正文","content":"想法"}));
        msg["via"] = "button".into();
        msg["url"] = "https://twitter.com/i/web/status/1789987654321001234".into();
        msg["body"] = "不要覆盖".into();
        assert_eq!(handle(root, &msg)["status"], "existing");
        go("change", json!({"id":1,"queued":false}));
        assert_eq!(handle(root, &msg)["status"], "added");
        let after = go("get", json!({"id":1}));
        assert_eq!(after["progress"], 44);
        assert_eq!(after["folder"], "研究");
        assert_eq!(after["star"], true);
        assert_eq!(after["title"], "编辑标题");
        assert_eq!(after["body"], doc["body"]);
        assert_eq!(after["notesCount"], 1);
        assert_eq!(after["origins"], json!(["X 书签", "X · 手动添加"]));
        go("change", json!({"id":1,"stage":"done"}));
        assert_eq!(handle(root, &msg)["status"], "archived");
        assert_eq!(go("boot", json!({}))["counts"]["queue"], 0);
        go("change", json!({"id":1,"hidden":true}));
        assert_eq!(handle(root, &msg)["status"], "trash");
        assert_eq!(go("boot", json!({}))["counts"]["all"], 0);
        assert_eq!(go("boot", json!({}))["trash"], 1);
    }
    #[test]
    fn direct_article_and_richer_capture_fill_missing_body_once() {
        let dir = tempfile::tempdir().unwrap();
        let mut m = capture();
        m["url"] = "https://x.com/i/article/1800111222333".into();
        m["body"] = "".into();
        assert_eq!(handle(dir.path(), &m)["status"], "added");
        m["url"] = "https://x.com/i/articles/1800111222333".into();
        m["body"] = "一段完整的文章内容".into();
        assert_eq!(handle(dir.path(), &m)["status"], "existing");
        let item = run(dir.path(), "get", &json!({"id":1})).unwrap();
        assert_eq!(item["kind"], "article");
        assert_eq!(item["body"], m["body"]);
        assert_eq!(
            run(dir.path(), "list", &json!({"view":"queue"})).unwrap()["total"],
            1
        );
    }
}
