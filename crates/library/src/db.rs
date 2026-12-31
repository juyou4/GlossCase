use crate::{address, cut, get, stamp};
use anyhow::{anyhow, ensure, Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::HashSet, path::Path, time::Duration};

pub fn connect(root: &Path) -> Result<Connection> {
    std::fs::create_dir_all(root)?;
    let db = Connection::open(root.join("glosscase.sqlite3")).context("无法打开本地资料库")?;
    db.busy_timeout(Duration::from_secs(8))?;
    db.pragma_update(None, "foreign_keys", "ON")?;
    let version: i32 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    ensure!(version <= 2, "当前资料库由较新版本创建，请更新 GlossCase");
    if version == 0 {
        db.execute_batch(include_str!("schema.sql"))?;
    }
    if version < 2 {
        db.execute_batch("BEGIN IMMEDIATE;
          CREATE INDEX IF NOT EXISTS shelf_meta ON items(hidden, saved DESC, id DESC, stage, star, kind, folder);
          CREATE INDEX IF NOT EXISTS pending_title ON items(saved DESC) WHERE title_custom=0 AND hidden=0 AND url!='';
          PRAGMA user_version=2; COMMIT;")?;
    }
    // Legacy libraries queue every unread item. Only explicit opt-outs need
    // storage. Keep the v2 item rows, saved dates and reading progress intact.
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS library_only (
            item INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE
        )",
    )?;
    Ok(db)
}

fn set_queue(db: &Connection, id: i64, queued: bool) -> Result<()> {
    if queued {
        db.execute("DELETE FROM library_only WHERE item=?1", [id])?;
    } else {
        db.execute("INSERT OR IGNORE INTO library_only(item) VALUES(?1)", [id])?;
    }
    Ok(())
}
pub fn setting(db: &Connection, k: &str) -> Result<String> {
    Ok(db
        .query_row("SELECT v FROM settings WHERE k=?", [k], |r| r.get(0))
        .optional()?
        .unwrap_or_default())
}
pub fn put_setting(db: &Connection, k: &str, v: &str) -> Result<()> {
    db.execute("INSERT OR REPLACE INTO settings VALUES(?,?)", [k, v])?;
    Ok(())
}
pub fn folder(db: &Connection, n: &str) -> Result<()> {
    if !n.trim().is_empty() {
        ensure!(n.chars().count() <= 66, "文件夹名称过长");
        db.execute("INSERT OR IGNORE INTO folders (name) VALUES(?)", [n.trim()])?;
    }
    Ok(())
}
pub fn folder_change(db: &mut Connection, p: &Value) -> Result<Value> {
    let from = get(p, "from");
    let to = get(p, "to");
    ensure!(!to.is_empty() || !from.is_empty(), "请输入名称");
    ensure!(to.chars().count() <= 66, "文件夹名称过长");
    let t = db.transaction()?;
    if !to.is_empty() && !from.eq_ignore_ascii_case(to) {
        ensure!(
            !t.query_row(
                "SELECT EXISTS(SELECT 1 FROM folders WHERE name=?)",
                [to],
                |r| r.get::<_, bool>(0)
            )?,
            "已有这个名称的文件夹"
        );
    }
    let key = |name: &str| format!("folder-tone:{name}");
    if from.is_empty() {
        folder(&t, to)?;
    } else {
        let previous: String = t
            .query_row("SELECT name FROM folders WHERE name=?", [from], |r| {
                r.get(0)
            })
            .optional()?
            .context("文件夹已移除")?;
        if to.is_empty() {
            t.execute("DELETE FROM folders WHERE name=?", [&previous])?;
            t.execute("DELETE FROM settings WHERE k=?", [key(&previous)])?;
        } else if previous != to {
            // Preserve creation order and the default colour through a rename.
            t.execute(
                "UPDATE folders SET name=?1 WHERE name=?2",
                params![to, previous],
            )?;
            t.execute(
                "UPDATE settings SET k=?1 WHERE k=?2",
                params![key(to), key(&previous)],
            )?;
        }
        if previous != to {
            t.execute(
                "UPDATE items SET folder=?1 WHERE folder=?2 COLLATE NOCASE",
                [to, &previous],
            )?;
        }
    }
    if !to.is_empty() && !p["tone"].is_null() {
        let tone = p["tone"]
            .as_u64()
            .filter(|v| *v < 7)
            .context("请选择可用的文件夹颜色")?;
        put_setting(&t, &key(to), &tone.to_string())?;
    }
    t.commit()?;
    Ok(Value::Null)
}

const ACTIVE:&str="EXISTS(SELECT 1 FROM appearances a JOIN feeds f ON a.feed=f.id WHERE a.item=i.id AND f.active=1 AND a.baseline=0)";
const SEARCH:&str="(lower(i.title||' '||i.subtitle||' '||i.site||' '||i.folder||' '||i.url||' '||i.summary) LIKE ?1 ESCAPE '\\' OR EXISTS(SELECT 1 FROM notes n WHERE n.item=i.id AND lower(n.quote||n.content||n.discussion) LIKE ?1 ESCAPE '\\'))";
const QUEUED: &str = "i.saved IS NOT NULL AND i.hidden=0 AND i.stage!='done'
    AND i.id NOT IN (SELECT item FROM library_only)";
pub fn overview(db: &Connection) -> Result<Value> {
    let counts=db.query_row(&format!("SELECT
 count(*) FILTER (WHERE {QUEUED}),
 count(*) FILTER (WHERE saved IS NOT NULL AND stage='done'),
 count(*) FILTER (WHERE saved IS NOT NULL AND star=1),
 count(*) FILTER (WHERE saved IS NOT NULL AND EXISTS (SELECT 1 FROM notes n WHERE n.item=i.id)),
 count(*) FILTER (WHERE saved IS NULL AND {ACTIVE}),
 count(*) FILTER (WHERE saved IS NOT NULL)
 FROM items i WHERE hidden=0"),[],|r|Ok(json!({"queue":r.get::<_,i64>(0)?,"done":r.get::<_,i64>(1)?,"star":r.get::<_,i64>(2)?,"notes":r.get::<_,i64>(3)?,"updates":r.get::<_,i64>(4)?,"all":r.get::<_,i64>(5)?})))?;
    // Resolve custom colours without a format migration. The default is based
    // on insertion identity, never on a folder's current position in the list.
    let folders = db
        .prepare(
            "WITH counts AS (
                SELECT folder AS name,count(*) AS total FROM items
                WHERE hidden=0 AND saved IS NOT NULL AND folder!=''
                GROUP BY folder
             )
             SELECT f.name,coalesce(c.total,0),coalesce(cast(s.v AS INTEGER),(f.rowid-1)%5)
             FROM folders f LEFT JOIN counts c ON c.name=f.name
             LEFT JOIN settings s ON s.k='folder-tone:'||f.name
             ORDER BY f.created,f.rowid",
        )?
        .query_map([], |r| {
            Ok(json!({
                "name":r.get::<_,String>(0)?, "count":r.get::<_,i64>(1)?, "tone":r.get::<_,i64>(2)?
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let feeds=db.prepare("SELECT id,title,url,checked,failure,size FROM feeds WHERE active=1 ORDER BY id")?
  .query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"name":r.get::<_,String>(1)?,"url":r.get::<_,String>(2)?,"checked":r.get::<_,Option<i64>>(3)?,"failure":r.get::<_,Option<String>>(4)?,"count":r.get::<_,i64>(5)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
    let trash: i64 = db.query_row(
        "SELECT count(*) FROM items WHERE hidden=1 AND saved IS NOT NULL",
        [],
        |r| r.get(0),
    )?;
    Ok(
        json!({"counts":counts,"folders":folders,"feeds":feeds,"seeded":setting(db,"seeded")?=="yes","topic":setting(db,"topic")?,"trash":trash}),
    )
}

/// Fetch just the first visible article in each folder on demand. The existing
/// folder_items index resolves the inner lookup. Never return a body or note.
pub fn folder_previews(db: &Connection) -> Result<Value> {
    let mut query = db.prepare(
        "SELECT f.name,i.id,substr(i.url,1,512),substr(i.title,1,160),
                substr(i.site,1,80),i.kind,i.saved,
                substr(coalesce(nullif(i.summary,''),i.subtitle),1,100)
         FROM folders f JOIN items i ON i.id=(
            SELECT k.id FROM items k
            WHERE k.folder=f.name AND k.saved IS NOT NULL AND k.hidden=0
            ORDER BY k.saved DESC,k.id DESC LIMIT 1
         ) ORDER BY f.created,f.rowid",
    )?;
    let rows = query.query_map([], |r| {
        let text = |col| r.get::<_, String>(col);
        Ok(json!({
            "folder":text(0)?, "id":r.get::<_,i64>(1)?, "url":text(2)?,
            "title":text(3)?, "site":text(4)?, "kind":text(5)?,
            "saved":r.get::<_,i64>(6)?, "excerpt":text(7)?
        }))
    })?;
    Ok(Value::Array(rows.collect::<rusqlite::Result<_>>()?))
}

pub(super) fn fields() -> String {
    format!("i.id,i.url,i.title,i.subtitle,i.site,i.kind,i.folder,i.stage,i.star,i.progress,i.created,i.saved,i.updated,(SELECT count(*) FROM notes n WHERE n.item=i.id),length(i.body),i.hidden,({QUEUED})")
}
pub(super) fn row_data(r: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    let text = |n| r.get::<_, String>(n);
    let num = |n| r.get::<_, i64>(n);
    Ok(
        json!({"id":num(0)?,"url":text(1)?,"title":text(2)?,"subtitle":text(3)?,"site":text(4)?,"kind":text(5)?,"folder":text(6)?,"stage":text(7)?,"star":num(8)?>0,
 "progress":num(9)?,"created":num(10)?,"saved":r.get::<_,Option<i64>>(11)?,"updated":num(12)?,"notesCount":num(13)?,"bodyLength":num(14)?,"hidden":num(15)?>0,"queued":num(16)?>0}),
    )
}

pub fn query(db: &Connection, p: &Value) -> Result<Value> {
    let view = get(p, "view");
    if matches!(view, "digest" | "preview") {
        return crate::digest::list(db, p, view == "preview");
    }
    let folder = get(p, "folder");
    let kind = get(p, "kind");
    let filter=match view{
    "updates"=>format!("i.saved IS NULL AND {ACTIVE}"),
    "feed"=>"EXISTS(SELECT 1 FROM appearances a JOIN feeds f ON f.id=a.feed WHERE a.item=i.id AND f.active=1 AND a.feed=?4)".to_owned(),
    "star"=>"i.saved IS NOT NULL AND i.star=1".to_owned(),
    "notes"=>"i.saved IS NOT NULL AND EXISTS (SELECT 1 FROM notes n WHERE n.item=i.id)".to_owned(),
    "folder"=>"i.saved IS NOT NULL AND i.folder=?2 COLLATE NOCASE".to_owned(),
    "done"=>"i.saved IS NOT NULL AND i.stage='done'".to_owned(),
    "trash"|"all"=>"i.saved IS NOT NULL".to_owned(),
    "search"=>format!("(i.saved IS NOT NULL OR {ACTIVE})"),
    _=>QUEUED.to_owned()
 };
    let sort=match get(p,"sort"){
    "title"=>"i.title COLLATE NOCASE, i.id",
    "old" if !matches!(view,"search"|"updates"|"feed")=>"i.saved,i.id",
    "old"=>"coalesce(i.saved,i.created),i.id",
    "edited"=>"i.updated DESC,i.id DESC",
    _ if view=="notes"=>"(SELECT max(updated) FROM notes n WHERE n.item=i.id) DESC,i.id DESC",
    _ if view=="updates"||view=="feed"=>"(SELECT max(a.published) FROM appearances a JOIN feeds f ON f.id=a.feed WHERE a.item=i.id AND f.active=1 AND (?4=0 OR a.feed=?4)) DESC,i.id DESC",
    "search"=>"coalesce(i.saved,i.created) DESC,i.id DESC",
    _=>"i.saved DESC,i.id DESC"
 };
    let term = cut(get(p, "search"), 200).to_lowercase();
    let pat = format!(
        "%{}%",
        term.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let topic = if view == "updates" && p["matched"] == true {
        setting(db, "topic")?
    } else {
        String::new()
    };
    let terms = crate::digest::keywords(&topic);
    let terms_json = serde_json::to_string(&terms)?;
    let sql=format!("FROM items i WHERE i.hidden={} AND {filter} AND (?3='' OR i.kind=?3) AND ?2 IS NOT NULL AND ?4>=0 AND (?1='%%' OR {SEARCH}) AND (?5='[]' OR EXISTS (SELECT 1 FROM json_each(?5) k WHERE instr(lower(i.title||' '||i.summary||' '||i.site),k.value)>0))",i32::from(view=="trash"));
    let feed = if view == "feed" {
        p["feed"].as_i64().unwrap_or(0)
    } else {
        0
    };
    let offset = p["offset"].as_i64().unwrap_or(0).max(0);
    let total: i64 = db.query_row(
        &format!("SELECT count(*) {sql}"),
        params![pat, folder, kind, feed, terms_json],
        |r| r.get(0),
    )?;
    let list_fields = fields().replace("length(i.body)", "0");
    let items = db
        .prepare(&format!(
            "SELECT {list_fields} {sql} ORDER BY {sort} LIMIT 50 OFFSET ?6"
        ))?
        .query_map(
            params![pat, folder, kind, feed, terms_json, offset],
            row_data,
        )?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(json!({"items":items,"total":total}))
}
pub fn detail(db: &Connection, id: i64) -> Result<Value> {
    let mut doc = db
        .query_row(
            &format!(
                "SELECT {},i.summary,i.body,i.prompt FROM items i WHERE id=?",
                fields()
            ),
            [id],
            |r| {
                let mut row = row_data(r)?;
                row["summary"] = r.get::<_, String>(17)?.into();
                row["body"] = r.get::<_, String>(18)?.into();
                row["prompt"] = r.get::<_, String>(19)?.into();
                Ok(row)
            },
        )
        .context("文章不存在")?;
    doc["origins"] = json!(db
        .prepare("SELECT reason FROM origins WHERE item=? ORDER BY rowid")?
        .query_map([id], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?);
    doc["notes"]=json!(db.prepare("SELECT id,quote,discussion,content,updated FROM notes WHERE item=? ORDER BY updated DESC,id DESC")?
  .query_map([id],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"quote":r.get::<_,String>(1)?,"discussion":r.get::<_,String>(2)?,"content":r.get::<_,String>(3)?,"updated":r.get::<_,i64>(4)?})))?.collect::<rusqlite::Result<Vec<_>>>()?);
    Ok(doc)
}
pub fn ingest(db: &mut Connection, p: &Value) -> Result<Value> {
    ingest_scoped(db, p, false)
}

// Only the native X endpoint supplies the second policy. Browser messages
// never reach dispatch() and cannot opt into ordinary import privileges.
pub(crate) fn ingest_x(db: &mut Connection, entry: Value, source: &str) -> Result<Value> {
    ingest_scoped(
        db,
        &json!({"entries":[entry],"source":source,"target":"queue"}),
        true,
    )
}
fn ingest_scoped(db: &mut Connection, p: &Value, from_x: bool) -> Result<Value> {
    let seed = p["seed"] == true;
    let target = get(p, "target");
    ensure!(matches!(target, "" | "queue" | "library"), "添加目标无效");
    let mut queued = vec![];
    let mut archived = 0;
    let mut enqueued = 0;
    let rows = p["entries"].as_array().context("没有可导入的内容")?;
    ensure!(rows.len() <= 2000, "一次最多导入 2,000 条");
    let t = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let mut added = 0;
    let mut ids = vec![];
    let mut pending = vec![];
    let mut invalid = 0;
    let mut known = HashSet::new();
    if !seed || setting(&t, "seeded")? != "yes" {
        for item in rows {
            let raw = get(item, "url");
            let body = get(item, "body");
            let label = get(item, "title");
            ensure!(
                body.chars().count() <= 500_000,
                "单条正文超过 50 万字符，请分段保存"
            );
            let (key, url, host, kind) = if raw.is_empty() && !body.is_empty() {
                let (kind, host) = if item["kind"] == "article" {
                    ("article", "本地文章")
                } else {
                    ("chat", "AI 对话")
                };
                (
                    format!(
                        "{kind}:{}",
                        Sha256::digest(body.as_bytes())
                            .iter()
                            .map(|b| format!("{b:02x}"))
                            .collect::<String>()
                    ),
                    "".to_owned(),
                    host.to_owned(),
                    kind,
                )
            } else if let Ok(a) = address::normalize(raw) {
                (a.key, a.link, a.host, a.kind)
            } else {
                invalid += 1;
                continue;
            };
            let kind = if from_x && item["article"] == true {
                "article"
            } else {
                kind
            };
            if !known.insert(key.clone()) {
                continue;
            }
            let group = cut(get(item, "folder"), 60);
            let site = cut(get(item, "site"), 96);
            let title = if label.is_empty() {
                host.clone()
            } else {
                cut(label, 450)
            };
            let source = if get(p, "source").is_empty() {
                "手动添加".to_owned()
            } else {
                cut(get(p, "source"), 140)
            };
            let now = stamp();
            let existing: Option<(i64, bool, bool, bool)> = t
                .query_row(
                    "SELECT id, saved IS NOT NULL AND hidden=0, stage='done',
                       id IN (SELECT item FROM library_only) FROM items WHERE canonical=?",
                    [&key],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?;
            let id = if let Some((id, kept, _, _)) = existing {
                if from_x {
                    if !kept
                        && t.query_row("SELECT hidden FROM items WHERE id=?", [id], |r| {
                            r.get::<_, bool>(0)
                        })?
                    {
                        return Ok(json!({"trashed":true}));
                    }
                    // A later explicit capture of an expanded article can fill
                    // a missing body. Never replace edited text or annotations.
                    if kind == "article" {
                        t.execute(
                            "UPDATE items SET kind='article' WHERE id=? AND kind='post'",
                            [id],
                        )?;
                    }
                    t.execute("UPDATE items SET
                      title=CASE WHEN title_custom=0 AND ?2!='' THEN ?2 ELSE title END,
                      title_custom=CASE WHEN title_custom=0 AND ?2!='' THEN 2 ELSE title_custom END,
                      body=CASE WHEN body='' THEN ?3 ELSE body END,
                      summary=CASE WHEN summary='' THEN ?4 ELSE summary END, updated=?5
                      WHERE id=?1 AND ((title_custom=0 AND ?2!='') OR (body='' AND ?3!='') OR (summary='' AND ?4!=''))",
                      params![id,cut(label,450),body,cut(get(item,"summary"),3000),now])?;
                }
                if !kept {
                    folder(&t, &group)?;
                    t.execute("UPDATE items SET saved=?1,updated=?1,hidden=0,folder=CASE WHEN ?2='' THEN folder ELSE ?2 END WHERE id=?3",params![now,group,id])?;
                    added += 1;
                }
                id
            } else {
                folder(&t, &group)?;
                t.execute("INSERT INTO items(canonical,url,title,subtitle,site,kind,summary,body,prompt,folder,created,saved,updated,title_custom) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11,?11,?12)",
        params![key,url,title,cut(get(item,"subtitle"),500),if site.is_empty(){host}else{site},kind,cut(get(item,"summary"),3000),cut(body,500_000),cut(get(item,"prompt"),2200),group,now,!(item["autoTitle"]==true||label.is_empty())])?;
                added += 1;
                t.last_insert_rowid()
            };
            // An import may contain old citations. Never undo a completed read
            // or silently remove a duplicate from the user's existing queue.
            let (_, kept, done, only) = existing.unwrap_or_default();
            if done {
                archived += 1;
            } else if target == "library" && !kept {
                set_queue(&t, id, false)?;
            } else if !only || target == "queue" {
                if !kept || only {
                    enqueued += 1;
                }
                if only {
                    set_queue(&t, id, true)?;
                }
                queued.push(id);
            }
            t.execute(
                "INSERT OR IGNORE INTO origins VALUES(?,?)",
                params![id, source],
            )?;
            if item["autoTitle"] == true
                && t.query_row(
                    "SELECT title_custom=0 AND url!='' FROM items WHERE id=?",
                    [id],
                    |r| r.get::<_, bool>(0),
                )?
            {
                pending.push(id);
            }
            ids.push(id);
        }
        if seed {
            put_setting(&t, "seeded", "yes")?;
        }
    }
    t.commit()?;
    Ok(json!({
        "ids": ids, "queued": queued, "enqueued": enqueued, "archived": archived,
        "pending": pending, "added": added, "invalid": invalid,
        "duplicates": rows.len().saturating_sub(added+invalid)
    }))
}
pub fn change(db: &mut Connection, id: i64, p: &Value) -> Result<Value> {
    let t = db.transaction()?;
    ensure!(
        get(p, "body").chars().count() <= 500_000,
        "正文超过 50 万字符，请分段保存"
    );
    let mut doc = detail(&t, id)?;
    let was_saved = !doc["saved"].is_null();
    let queue = p["queued"].as_bool();
    if let Some(want) = queue {
        ensure!(
            doc["hidden"] != true && (want || was_saved),
            "无法更改这条内容的待读状态"
        );
        if want && doc["stage"] == "done" {
            doc["stage"] = "later".into();
            doc["progress"] = 0.into();
        }
    }
    for f in [
        "star", "progress", "stage", "hidden", "folder", "body", "title",
    ] {
        if !p[f].is_null() {
            doc[f] = p[f].clone();
        }
    }
    let name = get(&doc, "title");
    ensure!(!name.is_empty(), "标题不能为空");
    let stage = get(&doc, "stage");
    ensure!(
        matches!(stage, "later" | "reading" | "done"),
        "阅读状态无效"
    );
    let group = get(&doc, "folder");
    folder(&t, group)?;
    let save =
        queue == Some(true) || p["save"] == true || p["star"] == true || !p["folder"].is_null();
    let now = stamp();
    let progress = if stage == "done" {
        100
    } else {
        doc["progress"].as_i64().unwrap_or_default().clamp(0, 99)
    };
    t.execute(
        "UPDATE items SET title=?1,star=?2,stage=?3,progress=?4,hidden=?5,folder=?6,updated=?7,
 saved=CASE WHEN ?8 THEN coalesce(saved,?7) ELSE saved END,body=CASE WHEN ?9 THEN ?10 ELSE body END,
 title_custom=MAX(title_custom,?11) WHERE id=?12",
        params![
            cut(name, 450),
            doc["star"] == true,
            stage,
            progress,
            doc["hidden"] == true,
            group,
            now,
            save,
            !p["body"].is_null(),
            cut(get(p, "body"), 500_000),
            !p["title"].is_null(),
            id
        ],
    )?;
    if let Some(want) = queue {
        set_queue(&t, id, want)?;
    } else if p["stage"] == "later" {
        set_queue(&t, id, true)?;
    } else if !was_saved && p["star"] == true && p["save"] != true {
        set_queue(&t, id, false)?;
    }
    t.commit()?;
    Ok(Value::Null)
}

pub fn note(db: &mut Connection, id: i64, p: &Value) -> Result<Value> {
    let t = db.transaction()?;
    let note_id = p["noteId"].as_i64().unwrap_or_default();
    let now = stamp();
    let args = [get(p, "quote"), get(p, "discussion"), get(p, "content")];
    if p["delete"] == true {
        t.execute(
            "DELETE FROM notes WHERE id=? AND item=?",
            params![note_id, id],
        )?;
    } else {
        ensure!(args.iter().any(|s| !s.is_empty()), "笔记内容不能为空");
        ensure!(
            args.iter().all(|s| s.chars().count() < 500_000),
            "单条笔记内容过长"
        );
        if note_id != 0 {
            let n=t.execute("UPDATE notes SET quote=?1,discussion=?2,content=?3,updated=?4 WHERE item=?5 AND id=?6",params![args[0],args[1],args[2],now,id,note_id])?;
            ensure!(n > 0, "笔记不存在");
        } else {
            t.execute("INSERT INTO notes(item,quote,discussion,content,created,updated) VALUES(?1,?2,?3,?4,?5,?5)",params![id,args[0],args[1],args[2],now])?;
        }
        t.execute(
            "UPDATE items SET saved=coalesce(saved,?1),updated=?1 WHERE id=?2",
            params![now, id],
        )?;
    }
    t.commit()?;
    Ok(Value::Null)
}
pub fn pending_titles(db: &Connection) -> Result<Vec<i64>> {
    let mut stmt=db.prepare("SELECT id FROM items WHERE saved IS NOT NULL AND hidden=0 AND title_custom=0 AND url!='' ORDER BY saved DESC,id DESC LIMIT 60")?;
    let ids = stmt
        .query_map([], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(ids)
}

pub fn fetch_article(db: &Connection, id: i64, only_title: bool) -> Result<Value> {
    let raw: String = db.query_row("SELECT url FROM items WHERE id=?", [id], |r| r.get(0))?;
    let addr = address::normalize(&raw)?;
    let page = crate::extract::article(&addr)?;
    if only_title && page.title.is_empty() {
        return Err(anyhow!("站点没有可用题名"));
    }
    if !only_title && page.body.is_empty() {
        return Err(anyhow!("未提取到正文，请打开原文或手动粘贴"));
    }
    db.execute(
        "UPDATE items SET title=CASE WHEN title_custom=0 AND ?1!='' THEN ?1 ELSE title END,
 title_custom=CASE WHEN title_custom=0 AND ?1!='' THEN 2 ELSE title_custom END,
 summary=CASE WHEN summary='' THEN ?2 ELSE summary END,
 body=CASE WHEN ?3=0 AND body='' THEN ?4 ELSE body END WHERE id=?5",
        params![page.title, page.summary, only_title, page.body, id],
    )?;
    if !page.original.is_empty() {
        db.execute(
            "INSERT OR IGNORE INTO origins VALUES(?,?)",
            params![id, page.original],
        )?;
    }
    Ok(json!({"title":page.title,"hasText":!page.body.is_empty()}))
}
