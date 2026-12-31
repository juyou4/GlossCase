use crate::{
    address, cut,
    extract::{self, Entry},
    get, stamp,
};
use anyhow::{ensure, Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

pub fn subscribe(db: &mut Connection, p: &Value) -> Result<Value> {
    let rows = p["feeds"].as_array().context("没有订阅源")?;
    ensure!(rows.len() <= 500, "一次最多添加 500 个订阅源");
    let t = db.transaction()?;
    let mut ids = vec![];
    let mut invalid = 0;
    for v in rows {
        let Ok(u) = address::checked(get(v, "url")) else {
            invalid += 1;
            continue;
        };
        if address::is_x(u.host_str().unwrap_or("")) {
            invalid += 1;
            continue;
        }
        let name = get(v, "name");
        let title = cut(
            if name.is_empty() {
                u.host_str().unwrap_or_default()
            } else {
                name
            },
            120,
        );
        let affected=t.execute("INSERT INTO feeds(title,url) VALUES(?1,?2)
      ON CONFLICT(url) DO UPDATE SET active=1,checked=NULL,attempted=NULL,etag=NULL,modified=NULL,failure=NULL,lease=0 WHERE active=0",params![title,u.as_str()])?;
        if affected > 0 {
            // Resubscribing should not resurface old, unsaved notifications.
            t.execute(
                "UPDATE appearances SET baseline=1 WHERE feed=(SELECT id FROM feeds WHERE url=?)",
                [u.as_str()],
            )?;
            ids.push(
                t.query_row("SELECT id FROM feeds WHERE url=?", [u.as_str()], |r| {
                    r.get::<_, i64>(0)
                })?,
            );
        }
    }
    t.commit()?;
    Ok(json!({"ids":ids,"invalid":invalid}))
}
fn accept(
    db: &mut Connection,
    id: i64,
    name: &str,
    entries: &[Entry],
    first: bool,
    etag: Option<String>,
    modified: Option<String>,
) -> Result<Value> {
    let t = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let active: bool = t.query_row("SELECT active FROM feeds WHERE id=?", [id], |r| r.get(0))?;
    ensure!(active, "来源已停用");
    let now = stamp();
    let mut fresh = 0;
    for e in entries.iter().rev() {
        let a = &e.addr;
        let seen: bool = t.query_row(
            "SELECT EXISTS(SELECT 1 FROM appearances WHERE feed=? AND guid=?)",
            params![id, e.guid],
            |r| r.get(0),
        )?;
        if seen {
            continue;
        }
        let old: Option<i64> = t
            .query_row("SELECT id FROM items WHERE canonical=?", [&a.key], |r| {
                r.get(0)
            })
            .optional()?;
        let item = if let Some(existing) = old {
            existing
        } else {
            t.execute("INSERT INTO items(canonical,url,title,site,kind,summary,created,updated,title_custom) VALUES(?1,?2,?3,?4,?5,?6,?7,?7,2)",
          params![a.key,a.link,e.title,name,a.kind,e.summary,now])?;
            if !first {
                fresh += 1;
            }
            t.last_insert_rowid()
        };
        t.execute(
            "INSERT OR IGNORE INTO origins(item,reason) VALUES(?,?)",
            params![item, name],
        )?;
        t.execute("INSERT OR IGNORE INTO appearances(feed,guid,item,baseline,published,discovered) VALUES(?,?,?,?,?,?)",
        params![id,e.guid,item,first,e.published,now])?;
    }
    t.execute(
        "UPDATE feeds SET checked=?,lease=0,etag=?,modified=?,size=?,failure=NULL WHERE id=?",
        params![now, etag, modified, entries.len(), id],
    )?;
    t.commit()?;
    Ok(json!({"added":fresh,"first":first,"seen":entries.len()}))
}

pub fn refresh(db: &mut Connection, id: i64) -> Result<Value> {
    let now = stamp();
    let n = db.execute(
        "UPDATE feeds SET attempted=?1,lease=?1+90 WHERE id=?2 AND active=1 AND lease<=?1",
        params![now, id],
    )?;
    ensure!(n > 0, "该来源正在检查或已停用");
    let result = (|| -> Result<Value> {
        let (url, name, checked, etag, modified): (
            String,
            String,
            Option<i64>,
            Option<String>,
            Option<String>,
        ) = db.query_row(
            "SELECT url,title,checked,etag,modified FROM feeds WHERE id=?",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )?;
        if let Some(r) = extract::feed(&url, etag, modified)? {
            let entries = extract::parse_feed(&r.text, &r.final_url)?;
            ensure!(
                !entries.is_empty() || checked.is_some(),
                "未识别到文章，检查订阅地址后再试"
            );
            accept(
                db,
                id,
                &name,
                &entries,
                checked.is_none(),
                r.etag,
                r.modified,
            )
        } else {
            db.execute(
                "UPDATE feeds SET lease=0,checked=?,failure=NULL WHERE id=?",
                params![now, id],
            )?;
            Ok(json!({"added":0,"first":false,"notModified":true}))
        }
    })();
    if let Err(ref e) = result {
        db.execute(
            "UPDATE feeds SET lease=0,failure=? WHERE id=?",
            params![cut(&e.to_string(), 180), id],
        )?;
    }
    result
}
pub fn due(db: &Connection, now: i64) -> Result<Vec<i64>> {
    let mut s=db.prepare("SELECT id FROM feeds WHERE active=1 AND lease<=?1 AND (attempted IS NULL OR attempted<=?1-14400) ORDER BY attempted LIMIT 32")?;
    let rows = s
        .query_map([now], |r| r.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{db, dispatch};
    #[test]
    fn baseline_replay_two_origins_unsubscribe() {
        let root = tempfile::tempdir().unwrap();
        let mut db = db::connect(root.path()).unwrap();
        subscribe(
            &mut db,
            &json!({"feeds":[{"url":"https://one.org/feed"},{"url":"https://two.org/feed"}]}),
        )
        .unwrap();
        let docs = (1..=2)
            .map(|i| Entry {
                addr: address::normalize(&format!("https://docs.org/article-{i}")).unwrap(),
                guid: i.to_string(),
                title: format!("Agent {i}"),
                summary: "test".into(),
                published: 100 + i,
            })
            .collect::<Vec<_>>();
        for i in 1..=2 {
            accept(
                &mut db,
                i,
                &format!("blog{i}"),
                &docs[..1],
                true,
                None,
                None,
            )
            .unwrap();
        }
        assert_eq!(db::overview(&db).unwrap()["counts"]["updates"], 0);
        for _ in 1..=2 {
            for i in 1..=2 {
                accept(&mut db, i, &format!("blog{i}"), &docs, false, None, None).unwrap();
            }
        }
        let q = db::query(&db, &json!({"view":"updates"})).unwrap();
        assert_eq!(q["total"], 1);
        let id = q["items"][0]["id"].as_i64().unwrap();
        assert_eq!(
            db::detail(&db, id).unwrap()["origins"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        db::note(
            &mut db,
            id,
            &json!({"quote":"句子","discussion":"讨论","content":"结论"}),
        )
        .unwrap();
        for f in 1..=2 {
            dispatch(&mut db, "unsubscribe", &json!({"id":f})).unwrap();
        }
        assert_eq!(db::overview(&db).unwrap()["counts"]["notes"], 1);
        assert_eq!(db::detail(&db, id).unwrap()["notes"][0]["content"], "结论");
        assert_eq!(
            db::query(&db, &json!({"view":"updates"})).unwrap()["total"],
            0
        );
    }
}
