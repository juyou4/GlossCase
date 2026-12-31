use anyhow::{ensure, Context, Result};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub mod address;
pub mod browser;
mod db;
mod digest;
mod extract;
mod feeds;
pub const APP_ID: &str = "org.glosscase.reader";

pub fn default_dir() -> Result<PathBuf> {
    if let Some(p) = std::env::var_os("GLOSSCASE_DATA_DIR").filter(|v| !v.is_empty()) {
        return Ok(PathBuf::from(p));
    }
    Ok(dirs::data_local_dir()
        .context("找不到系统应用目录")?
        .join(APP_ID))
}
fn cut(s: &str, limit: usize) -> String {
    s.trim().chars().take(limit).collect()
}
fn stamp() -> i64 {
    chrono::Utc::now().timestamp()
}
fn get<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("").trim()
}
pub fn run(root: &Path, op: &str, p: &Value) -> Result<Value> {
    let mut conn = db::connect(root)?;
    dispatch(&mut conn, op, p)
}
pub fn backup_to(root: &Path, to: &Path) -> Result<()> {
    let conn = db::connect(root)?;
    ensure!(!to.exists(), "为保护备份，请选择一个新文件名");
    conn.backup(rusqlite::MAIN_DB, to, None)?;
    Ok(())
}
fn dispatch(conn: &mut Connection, op: &str, p: &Value) -> Result<Value> {
    let id = || p["id"].as_i64().context("缺少条目标识");
    match op {
        "boot" => db::overview(conn),
        "folder-previews" => db::folder_previews(conn),
        "pending-titles" => Ok(json!(db::pending_titles(conn)?)),
        "list" => db::query(conn, p),
        "get" => db::detail(conn, id()?),
        "add" => db::ingest(conn, p),
        "change" => db::change(conn, id()?, p),
        "folder" => db::folder_change(conn, p),
        "note" => db::note(conn, id()?, p),
        "fetch" => db::fetch_article(conn, id()?, p["onlyTitle"] == true),
        "subscribe" => feeds::subscribe(conn, p),
        "refresh" => feeds::refresh(conn, id()?),
        "due" => Ok(json!(feeds::due(conn, stamp())?)),
        "unsubscribe" => {
            conn.execute("UPDATE feeds SET active=0,lease=0 WHERE id=?", [id()?])?;
            Ok(Value::Null)
        }
        "topic" => {
            db::put_setting(conn, "topic", &cut(get(p, "text"), 280))?;
            Ok(Value::Null)
        }
        "check-due" => {
            let mut result = vec![];
            for f in feeds::due(conn, stamp())? {
                result.push(match feeds::refresh(conn, f) {
                    Ok(v) => json!({"feed":f,"result":v}),
                    Err(e) => json!({"feed":f,"error":e.to_string()}),
                })
            }
            Ok(json!(result))
        }
        _ => anyhow::bail!("未知操作"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folder_colours_survive_rename_and_do_not_shift_on_delete() {
        let root = tempfile::tempdir().unwrap();
        let go = |op: &str, args: Value| run(root.path(), op, &args).unwrap();
        go(
            "add",
            json!({"entries":[{"title":"测试","url":"https://example.org/one","folder":"工程"}]}),
        );
        go("folder", json!({"to":"相邻"}));
        go("folder", json!({"from":"工程","to":"工程","tone":6}));
        go("folder", json!({"from":"工程","to":"文献"}));
        let info = go("boot", json!({}));
        assert_eq!(
            info["folders"],
            json!([
                {"name":"文献","count":1,"tone":6},{"name":"相邻","count":0,"tone":1}
            ])
        );
        assert!(run(
            root.path(),
            "folder",
            &json!({"from":"文献","to":"相邻","tone":3})
        )
        .is_err());
        assert!(run(
            root.path(),
            "folder",
            &json!({"from":"文献","to":"更名","tone":11})
        )
        .is_err());
        assert_eq!(go("get", json!({"id":1}))["folder"], "文献");
        go("folder", json!({"from":"文献"}));
        assert_eq!(go("get", json!({"id":1}))["folder"], "");
        assert_eq!(go("boot", json!({}))["folders"][0]["tone"], 1);
        go("folder", json!({"to":"文献"}));
        assert_ne!(go("boot", json!({}))["folders"][1]["tone"], 6);
    }

    #[test]
    fn folder_previews_follow_the_list_without_exposing_notes_or_bodies() {
        let root = tempfile::tempdir().unwrap();
        let go = |op: &str, args: Value| run(root.path(), op, &args).unwrap();
        go("folder", json!({"to":"空白"}));
        go(
            "add",
            json!({"entries":[
                {"url":"https://example.org/a","title":"第一篇","folder":"收藏"},
                {"url":"https://example.org/b","title":"第二篇","folder":"收藏",
                 "summary":"文".repeat(125),"body":"正文保留在阅读区"},
                {"url":"https://example.org/c","title":"未归类"}
            ]}),
        );
        go("note", json!({"id":2,"content":"私密笔记"}));
        let covers = || go("folder-previews", json!({}));
        let initial = covers();
        assert_eq!(initial.as_array().unwrap().len(), 1);
        assert_eq!(initial[0]["title"], "第二篇");
        assert_eq!(initial[0]["excerpt"], "文".repeat(100));
        assert!(!initial.to_string().contains("私密笔记"));
        assert!(!initial.to_string().contains("正文保留"));
        go("change", json!({"id":2,"hidden":true}));
        assert_eq!(covers()[0]["title"], "第一篇");
        go("change", json!({"id":1,"folder":"空白"}));
        assert_eq!(covers()[0]["folder"], "空白");
        let db = db::connect(root.path()).unwrap();
        db.execute("UPDATE items SET saved=NULL WHERE id=1", [])
            .unwrap();
        assert_eq!(covers(), json!([]));
    }

    #[test]
    fn v2_library_defaults_to_the_previous_queue_without_changing_records() {
        let root = tempfile::tempdir().unwrap();
        let db = db::connect(root.path()).unwrap();
        db.execute_batch(
            "DROP TABLE library_only;
          INSERT INTO items(canonical,title,created,saved,updated,kind,stage,star,progress)
          VALUES('old:1','旧对话',1,1,1,'chat','reading',1,34),
                ('old:2','已读文章',2,2,2,'article','done',1,100),
                ('old:3','订阅',3,NULL,3,'article','later',0,0);",
        )
        .unwrap();
        drop(db);
        let go = |op: &str, p: Value| run(root.path(), op, &p).unwrap();
        let counts = go("boot", json!({}))["counts"].clone();
        assert_eq!(counts["all"], 2);
        assert_eq!(counts["queue"], 1);
        assert_eq!(counts["star"], 2);
        assert_eq!(counts["done"], 1);
        assert_eq!(
            go("list", json!({"view":"queue"}))["items"][0]["title"],
            "旧对话"
        );
        assert_eq!(go("get", json!({"id":1}))["progress"], 34);
        go("change", json!({"id":3,"star":true}));
        assert_eq!(go("boot", json!({}))["counts"]["queue"], 1);
        assert_eq!(go("boot", json!({}))["counts"]["star"], 3);
        go("change", json!({"id":3,"queued":true}));
        assert_eq!(go("boot", json!({}))["counts"]["queue"], 2);
    }

    #[test]
    fn library_choices_are_independent_of_stars_folders_and_progress() {
        let temp = tempfile::tempdir().unwrap();
        let go = |op: &str, p: Value| run(temp.path(), op, &p).unwrap();
        let entry = json!({"title":"内容","url":"https://example.org/r","folder":"案例"});
        let out = go("add", json!({"entries":[entry],"target":"library"}));
        assert_eq!(out["queued"], json!([]));
        go("change", json!({"id":1,"star":true,"progress":32}));
        go("note", json!({"id":1,"content":"保留笔记"}));
        for (view, n) in [
            ("queue", 0),
            ("star", 1),
            ("all", 1),
            ("notes", 1),
            ("done", 0),
        ] {
            assert_eq!(go("list", json!({"view":view}))["total"], n);
            assert_eq!(go("boot", json!({}))["counts"][view], n);
        }
        let again = go("add", json!({"entries":[entry],"target":"queue"}));
        assert_eq!(again["queued"], json!([1]));
        assert_eq!(again["enqueued"], 1);
        let duplicate = go("add", json!({"entries":[entry],"target":"queue"}));
        assert_eq!(duplicate["enqueued"], 0);
        assert_eq!(duplicate["queued"], json!([1]));
        assert_eq!(again["added"], 0);
        go("add", json!({"entries":[entry],"target":"library"}));
        assert_eq!(go("list", json!({"view":"queue"}))["total"], 1);
        go("change", json!({"id":1,"queued":false}));
        let doc = go("get", json!({"id":1}));
        assert_eq!(doc["queued"], false);
        assert_eq!(doc["progress"], 32);
        assert_eq!(doc["stage"], "later");
        assert_eq!(doc["folder"], "案例");
        assert_eq!(doc["notesCount"], 1);
        assert_eq!(doc["star"], true);
        go("change", json!({"id":1,"stage":"done"}));
        let archived = go("add", json!({"entries":[entry],"target":"queue"}));
        assert_eq!(archived["archived"], 1);
        assert_eq!(archived["queued"], json!([]));
        assert_eq!(go("get", json!({"id":1}))["progress"], 100);
        go("change", json!({"id":1,"queued":true}));
        let doc = go("get", json!({"id":1}));
        assert_eq!(doc["queued"], true);
        assert_eq!(doc["progress"], 0);
        assert_eq!(doc["stage"], "later");
        assert_eq!(doc["star"], true);
        go("change", json!({"id":1,"hidden":true}));
        assert_eq!(go("get", json!({"id":1}))["queued"], false);
        assert_eq!(go("boot", json!({}))["counts"]["queue"], 0);
        go("change", json!({"id":1,"hidden":false}));
        assert_eq!(go("boot", json!({}))["counts"]["queue"], 1);
    }

    #[test]
    fn plain_text_articles_and_chats_deduplicate_within_their_own_kind() {
        let root = tempfile::tempdir().unwrap();
        let go = |op: &str, p: Value| run(root.path(), op, &p).unwrap();
        let input = json!({"entries":[
            {"title":"摘文","body":"内容相同","kind":"article"},
            {"title":"对话","body":"内容相同"},
            {"title":"副本","body":"内容相同","kind":"article"}
        ], "target":"queue"});
        let result = go("add", input.clone());
        assert_eq!(result["added"], 2);
        assert_eq!(result["queued"], json!([1, 2]));
        assert_eq!(go("add", input)["added"], 0);
        for (kind, id) in [("article", 1), ("chat", 2)] {
            let result = go("list", json!({"view":"queue","kind":kind}));
            assert_eq!(result["total"], 1);
            assert_eq!(result["items"][0]["id"], id);
            let doc = go("get", json!({"id":id}));
            assert_eq!(doc["body"], "内容相同");
            assert_eq!(doc["url"], "");
        }
    }

    #[test]
    fn saves_twice_and_keeps_note() {
        let temp = tempfile::tempdir().unwrap();
        let go = |cmd: &str, p: Value| run(temp.path(), cmd, &p).unwrap();
        let p = json!({"entries":[{"title":"工程协作","url":"https://sample.org/?utm_source=x","folder":"工程"},{"url":"http://localhost/"}],"source":"对话 A"});
        assert_eq!(go("add", p.clone())["added"], 1);
        assert_eq!(go("add", p)["added"], 0);
        go("change", json!({"id":1,"star":true,"stage":"done"}));
        go(
            "note",
            json!({"id":1,"quote":"一句原文","content":"新想法","discussion":"依据在哪里？"}),
        );
        go(
            "add",
            json!({"entries":[{"url":"https://sample.org/","title":"duplicate"}],"source":"对话 B"}),
        );
        let entry = go("get", json!({"id":1}));
        assert_eq!(entry["origins"].as_array().unwrap().len(), 2);
        assert_eq!(entry["stage"], "done");
        assert_eq!(entry["title"], "工程协作");
        for (kind, n) in [
            ("queue", 0),
            ("notes", 1),
            ("done", 1),
            ("star", 1),
            ("all", 1),
            ("trash", 0),
        ] {
            assert_eq!(go("list", json!({"view":kind}))["total"], n);
        }
        assert_eq!(
            go("list", json!({"view":"search","search":"新想"}))["total"],
            1
        );
        go("folder", json!({"from":"工程","to":"另一个文件夹"}));
        go("change", json!({"id":1,"hidden":true}));
        assert_eq!(go("boot", json!({}))["trash"], 1);
        go("change", json!({"id":1,"hidden":false}));
        assert_eq!(go("get", json!({"id":1}))["folder"], "另一个文件夹");
        assert_eq!(go("get", json!({"id":1}))["notesCount"], 1);
        let path = temp.path().join("backup.sqlite3");
        backup_to(temp.path(), &path).unwrap();
        assert!(backup_to(temp.path(), &path).is_err());
        assert_eq!(
            Connection::open(&path)
                .unwrap()
                .query_row("SELECT count(*) FROM notes", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn fifty_rows_per_page() {
        let temp = tempfile::tempdir().unwrap();
        let entries: Vec<_> = (0..63)
            .map(|i| json!({"title":format!("第{i}篇"),"url":format!("https://example.com/{i}")}))
            .collect();
        run(temp.path(), "add", &json!({"entries":entries})).unwrap();
        assert_eq!(
            run(temp.path(), "list", &json!({})).unwrap()["items"]
                .as_array()
                .unwrap()
                .len(),
            50
        );
        assert_eq!(
            run(temp.path(), "list", &json!({"offset":50})).unwrap()["items"]
                .as_array()
                .unwrap()
                .len(),
            13
        );
    }
}
