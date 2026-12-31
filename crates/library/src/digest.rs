//! A bounded, local selection of new items. Requesting a preview never changes a baseline.
use crate::{db, get, stamp};
use anyhow::Result;
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

pub fn keywords(s: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    s.split([',', '，', '、', '\n'])
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && seen.insert(s.clone()))
        .take(15)
        .collect()
}

struct Pick {
    id: i64,
    site: String,
    title: String,
    reason: String,
    score: i64,
    published: i64,
}

pub fn list(conn: &Connection, p: &Value, preview: bool) -> Result<Value> {
    let topic = keywords(&db::setting(conn, "topic")?);
    let kind = get(p, "kind");
    let now = stamp();
    // Only project small columns while scoring. An article's body stays on disk.
    let mut q=conn.prepare("
        SELECT i.id, i.title, i.site, i.summary, max(coalesce(nullif(a.published,0),a.discovered)),count(DISTINCT a.feed)
        FROM appearances a JOIN feeds f ON f.id=a.feed AND f.active=1 JOIN items i ON i.id=a.item
        WHERE i.saved IS NULL AND i.hidden=0 AND (?1 OR (a.baseline=0 AND a.discovered>=?2))
          AND (?3='' OR i.kind=?3)
        GROUP BY i.id ORDER BY 5 DESC,i.id DESC LIMIT 3000")?;
    let mut rows = q.query(params![preview, now - 86400, kind])?;
    let mut picks = Vec::new();
    while let Some(r) = rows.next()? {
        let title: String = r.get(1)?;
        let site: String = r.get(2)?;
        let summary: String = r.get(3)?;
        let published: i64 = r.get(4)?;
        let sources: i64 = r.get(5)?;
        let lower = title.to_lowercase();
        let haystack = format!("{lower} {} {}", summary.to_lowercase(), site.to_lowercase());
        let hits: Vec<_> = topic.iter().filter(|w| haystack.contains(*w)).collect();
        if !topic.is_empty() && hits.is_empty() {
            continue;
        }
        let headline = hits.iter().any(|w| lower.contains(w.as_str()));
        let method = [
            "evaluation",
            "benchmark",
            "experiment",
            "case study",
            "postmortem",
            "复盘",
            "实测",
            "评测",
            "案例",
            "实验",
        ]
        .iter()
        .any(|s| haystack.contains(s));
        let recent = published >= now - 2 * 86400;
        let score = hits.len().min(3) as i64 * 4
            + i64::from(headline) * 3
            + i64::from(method) * 2
            + i64::from(sources > 1) * 2
            + i64::from(recent);
        let mut why = vec![];
        if !hits.is_empty() {
            why.push(format!("命中「{}」", hits[0]))
        }
        if method {
            why.push("提到实验或案例".to_owned())
        }
        if sources > 1 {
            why.push(format!("{sources} 个来源"))
        }
        if why.is_empty() {
            why.push(
                if preview {
                    "往期文章"
                } else {
                    "近 24 小时发现"
                }
                .to_owned(),
            )
        }
        picks.push(Pick {
            id: r.get(0)?,
            site,
            title: lower.split_whitespace().collect::<String>(),
            reason: why.join(" · "),
            score,
            published,
        });
    }
    picks.sort_by(|a, b| (b.score, b.published, b.id).cmp(&(a.score, a.published, a.id)));
    let mut sites = HashMap::new();
    let mut titles = HashSet::new();
    let mut output = vec![];
    let fields = db::fields().replace("length(i.body)", "0");
    let mut stmt = conn.prepare(&format!("SELECT {fields} FROM items i WHERE i.id=?"))?;
    for item in picks {
        let count = sites.entry(item.site).or_insert(0);
        if *count >= 2 || !titles.insert(item.title) {
            continue;
        }
        *count += 1;
        let mut row = stmt.query_row([item.id], db::row_data)?;
        row["reason"] = item.reason.into();
        row["published"] = item.published.into();
        output.push(row);
        if output.len() == 5 {
            break;
        }
    }
    Ok(json!({"total":output.len(),"items":output}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{dispatch, feeds};
    #[test]
    fn preview_never_notifies_and_digest_honors_topics_sources_and_recency() {
        let root = tempfile::tempdir().unwrap();
        let mut db = db::connect(root.path()).unwrap();
        for i in 1..=3 {
            feeds::subscribe(
                &mut db,
                &json!({"feeds":[{"url":format!("https://site{i}.org/feeds")}]}),
            )
            .unwrap();
        }
        for i in 1..=12 {
            let f = (i - 1) / 4 + 1;
            let now = stamp();
            db.execute(
                "INSERT INTO items(canonical,title,site,created,updated) VALUES (?1,?2,?3,?4,?4)",
                params![
                    format!("item{i}"),
                    format!("Agent {i}"),
                    format!("Site{f}"),
                    now
                ],
            )
            .unwrap();
            db.execute("INSERT INTO appearances(feed,item,guid,baseline,published,discovered) VALUES (?1,?2,?2,1,?3,?3)",params![f,i,now]).unwrap();
        }
        let check = |db: &Connection, v: &str| {
            db::query(db, &json!({"view":v})).unwrap()["total"]
                .as_i64()
                .unwrap()
        };
        assert_eq!(check(&db, "preview"), 5);
        assert_eq!(check(&db, "digest"), 0);
        assert_eq!(check(&db, "updates"), 0);
        db.execute("UPDATE appearances SET baseline=0,discovered=CASE WHEN item=3 THEN discovered-86401 ELSE discovered END",[]).unwrap();
        assert_eq!(check(&db, "digest"), 5);
        db::put_setting(&db, "topic", "What's new，AGENT 3，agent 4，agent 4").unwrap();
        assert_eq!(check(&db, "digest"), 1);
        assert_eq!(
            db::query(&db, &json!({"view":"updates","matched":true})).unwrap()["total"],
            2
        );
        dispatch(&mut db, "change", &json!({"id":4,"save":true})).unwrap();
        assert_eq!(check(&db, "digest"), 0);
        assert_eq!(check(&db, "preview"), 1);
        dispatch(&mut db, "unsubscribe", &json!({"id":1})).unwrap();
        assert_eq!(check(&db, "preview"), 0);
        assert_eq!(check(&db, "queue"), 1);
    }
}
