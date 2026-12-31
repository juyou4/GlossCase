use crate::{
    address::{self, Address},
    cut,
};
use anyhow::{anyhow, ensure, Context, Result};
use dom_query::Document;
use reqwest::{blocking::Client, header, redirect, StatusCode};
use serde_json::Value;
use std::{io::Read, time::Duration};

const HTML_MAX: usize = 4 * 1024 * 1024;
const XML_MAX: usize = 6 * 1024 * 1024;

pub struct Response {
    pub text: String,
    pub etag: Option<String>,
    pub modified: Option<String>,
    pub final_url: url::Url,
}

fn public_http(url: &str) -> Result<url::Url> {
    let u = address::checked(url)?;
    ensure!(
        matches!(u.port_or_known_default(), Some(80 | 443)),
        "仅抓取标准网页端口"
    );
    let h = u.host_str().unwrap_or_default().trim_end_matches('.');
    ensure!(
        !address::is_x(h) || h == "api.fxtwitter.com",
        "X 内容请使用帖子链接导入"
    );
    Ok(u)
}

fn download(
    raw: &str,
    limit: usize,
    previous: Option<(Option<String>, Option<String>)>,
) -> Result<Option<Response>> {
    let url = public_http(raw)?;
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(16))
        .user_agent("GlossCase/0.1 (personal reading library)")
        .redirect(redirect::Policy::custom(|a| {
            if a.previous().len() > 5 || public_http(a.url().as_str()).is_err() {
                a.stop()
            } else {
                a.follow()
            }
        }))
        .build()?;
    let mut request = client.get(url);
    if let Some((etag, date)) = previous {
        if let Some(s) = etag {
            request = request.header(header::IF_NONE_MATCH, s);
        }
        if let Some(s) = date {
            request = request.header(header::IF_MODIFIED_SINCE, s);
        }
    }
    let r = request.send().map_err(|e| {
        if e.is_timeout() {
            anyhow!("请求超时，请稍后重试")
        } else {
            anyhow!("无法连接站点，请检查网络或稍后重试")
        }
    })?;
    if r.status() == StatusCode::NOT_MODIFIED {
        return Ok(None);
    }
    ensure!(
        r.status().is_success(),
        "站点返回 HTTP {}",
        r.status().as_u16()
    );
    let val = |k| {
        r.headers()
            .get(k)
            .and_then(|x| x.to_str().ok())
            .map(String::from)
    };
    let etag = val(header::ETAG);
    let modified = val(header::LAST_MODIFIED);
    let mime = val(header::CONTENT_TYPE).unwrap_or_default().to_lowercase();
    ensure!(
        !mime.contains("application/pdf")
            && !mime.starts_with("image/")
            && !mime.contains("octet-stream"),
        "这是文件，使用「打开原文」阅读"
    );
    let final_url = r.url().clone();
    let mut buf = Vec::new();
    r.take((limit + 1) as u64)
        .read_to_end(&mut buf)
        .context("未能读完响应")?;
    ensure!(buf.len() <= limit, "响应过大，请打开原文阅读");
    let text = String::from_utf8(buf).context("暂不支持该站的文字编码")?;
    Ok(Some(Response {
        text,
        etag,
        modified,
        final_url,
    }))
}

pub fn feed(raw: &str, etag: Option<String>, modified: Option<String>) -> Result<Option<Response>> {
    download(raw, XML_MAX, Some((etag, modified)))
}

#[derive(Debug, Default)]
pub struct Page {
    pub title: String,
    pub body: String,
    pub summary: String,
    pub original: String,
}
fn clean(txt: &str) -> String {
    txt.split_whitespace().collect::<Vec<_>>().join(" ")
}
fn html_page(text: &str, base: &url::Url) -> Result<Page> {
    let document = Document::from(text);
    let attr = |s: &str| {
        document
            .select(s)
            .first()
            .attr("content")
            .map(|a| clean(&a))
            .unwrap_or_default()
    };
    let title = [
        attr("meta[property='og:title']"),
        attr("meta[name='twitter:title']"),
        clean(&document.select("h1").first().text()),
        clean(&document.select("title").first().text()),
    ]
    .into_iter()
    .find(|s| !s.is_empty())
    .unwrap_or_default();
    let lower = title.to_lowercase();
    ensure!(
        ![
            "just a moment",
            "access denied",
            "attention required",
            "captcha",
            "security verification",
            "请完成验证",
            "请稍候",
            "安全验证"
        ]
        .iter()
        .any(|s| lower.contains(s)),
        "站点要求验证，请用浏览器打开或粘贴正文"
    );
    let summary = [
        attr("meta[name='description']"),
        attr("meta[property='og:description']"),
    ]
    .into_iter()
    .find(|s| !s.is_empty())
    .unwrap_or_default();
    let mut original = String::new();
    if matches!(base.host_str(), Some("www.bestblogs.dev" | "bestblogs.dev")) {
        let targets: std::collections::BTreeSet<String> = document
            .select("a[href]")
            .iter()
            .filter(|a| {
                a.text().contains("查看原文") || a.text().to_lowercase().contains("read original")
            })
            .filter_map(|a| a.attr("href"))
            .filter_map(|a| base.join(&a).ok())
            .filter_map(|u| address::normalize(u.as_str()).ok().map(|a| a.link))
            .collect();
        if targets.len() == 1 {
            original = targets.into_iter().next().unwrap();
        }
    }
    document.select("script,style,noscript,svg,form,aside,button,nav,footer,iframe,[hidden],[aria-hidden='true'],.newsletter,.share,.advertisement,.sidebar,.comments").remove();
    if matches!(
        base.host_str(),
        Some("arxiv.org" | "www.arxiv.org" | "export.arxiv.org")
    ) && base.path().starts_with("/abs/")
    {
        document
            .select("blockquote.abstract .descriptor,.authors .descriptor,h1.title .descriptor")
            .remove();
        let abstract_text = clean(&document.select("blockquote.abstract").first().text());
        let authors = clean(&document.select(".authors").first().text());
        let paper_title = clean(&document.select("h1.title").first().text());
        if !abstract_text.is_empty() {
            let body = [authors, "## 摘要".into(), abstract_text.clone()]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join("\n\n");
            return Ok(Page {
                title: cut(
                    if paper_title.is_empty() {
                        &title
                    } else {
                        &paper_title
                    },
                    450,
                ),
                summary: cut(&abstract_text, 620),
                body,
                original,
            });
        }
    }
    let mut sections = Vec::new();
    for root in [
        "article",
        ".post-content",
        ".entry-content",
        ".prose",
        "main",
        "body",
    ] {
        let area = document.select(root).first();
        if !area.exists() {
            continue;
        }
        let mut blocks = vec![];
        for p in area.select("h2,h3,h4,p,pre,li,blockquote").iter() {
            if p.select("p,pre,ul,ol").exists() && !p.is("pre") {
                continue;
            }
            let mut t = if p.is("pre") {
                // Some technical blogs render one div per line, with a separate numeric gutter.
                let rows = p.select("div.flex-row > div.flex-1");
                if rows.exists() {
                    rows.iter()
                        .map(|r| r.text().to_string())
                        .collect::<Vec<_>>()
                        .join("\n")
                        .trim_end()
                        .to_owned()
                } else {
                    p.text().trim_end().to_owned()
                }
            } else {
                clean(&p.text())
            };
            if t.is_empty() || t == title || blocks.last() == Some(&t) {
                continue;
            }
            if p.is("h2,h3,h4") {
                t.insert_str(0, "## ")
            }
            if p.is("li") {
                t.insert_str(0, "• ")
            }
            if p.is("pre") {
                t = format!("~~~\n{t}\n~~~")
            }
            blocks.push(t);
            if blocks.len() >= 2400 {
                break;
            }
        }
        if blocks.len() > sections.len() {
            sections = blocks
        }
        if sections.len() >= 3 {
            break;
        }
    }
    let body = sections.join("\n\n");
    ensure!(
        !body.is_empty() || !title.is_empty(),
        "无法识别文章，可手动粘贴正文"
    );
    Ok(Page {
        title: cut(&title, 450),
        body: cut(&body, 500_000),
        summary: cut(&summary, 620),
        original,
    })
}

pub fn article(a: &Address) -> Result<Page> {
    if let Some(id) = &a.status_id {
        let response = download(
            &format!("https://api.fxtwitter.com/status/{id}"),
            HTML_MAX,
            None,
        )?
        .context("无可读内容")?;
        let obj: Value = serde_json::from_str(&response.text).context("无法识别帖子")?;
        let tweet = &obj["tweet"];
        let body = tweet["text"].as_str().unwrap_or_default().trim();
        ensure!(!body.is_empty(), "帖子不可用，保留原链接");
        let author = tweet["author"]["name"].as_str().unwrap_or("X");
        return Ok(Page {
            title: format!("{} · {}", author, cut(body, 70)),
            body: body.to_string(),
            ..Default::default()
        });
    }
    ensure!(
        !address::is_x(&a.host),
        "请在 X 展开文章后使用 GlossCase 按钮保存，或手动粘贴正文"
    );
    ensure!(
        !a.link
            .to_lowercase()
            .split('?')
            .next()
            .unwrap_or("")
            .ends_with(".pdf"),
        "使用「打开原文」阅读 PDF，或粘贴摘录"
    );
    let response = download(&a.link, HTML_MAX, None)?.context("内容未变化")?;
    html_page(&response.text, &response.final_url)
}

#[derive(Debug)]
pub struct Entry {
    pub addr: Address,
    pub guid: String,
    pub title: String,
    pub summary: String,
    pub published: i64,
}
fn date(s: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(s)
        .or_else(|_| chrono::DateTime::parse_from_rfc2822(s))
        .map(|d| d.timestamp())
        .unwrap_or_default()
}
pub fn parse_feed(text: &str, base: &url::Url) -> Result<Vec<Entry>> {
    let xml = roxmltree::Document::parse_with_options(
        text,
        roxmltree::ParsingOptions {
            nodes_limit: 240_000,
            ..Default::default()
        },
    )
    .context("无法识别 RSS / Atom，请检查订阅地址")?;
    let root = xml.root_element().tag_name().name();
    ensure!(
        matches!(root, "rss" | "RDF" | "feed"),
        "需要 RSS 或 Atom 订阅地址"
    );
    let mut items = Vec::new();
    let mut found = false;
    for node in xml
        .descendants()
        .filter(|n| n.is_element() && matches!(n.tag_name().name(), "item" | "entry"))
        .take(5000)
    {
        found = true;
        let get = |keys: &[&str]| {
            keys.iter()
                .find_map(|key| {
                    node.children()
                        .find(|n| n.is_element() && n.tag_name().name() == *key)
                        .and_then(|n| n.text())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                })
                .unwrap_or_default()
        };
        let link = node
            .children()
            .find(|n| {
                n.is_element()
                    && n.tag_name().name() == "link"
                    && matches!(n.attribute("rel"), None | Some("alternate"))
                    && n.attribute("href").is_some()
            })
            .and_then(|n| n.attribute("href"))
            .unwrap_or_else(|| get(&["link", "guid"]));
        if link.is_empty() {
            continue;
        }
        let Ok(url) = base.join(link) else { continue };
        let Ok(addr) = address::normalize(url.as_str()) else {
            continue;
        };
        let guid = get(&["guid", "id"]);
        let guid = if guid.is_empty() {
            addr.key.clone()
        } else {
            cut(guid, 1500)
        };
        let title = clean(get(&["title"]));
        let title = if title.is_empty() {
            addr.host.clone()
        } else {
            cut(&title, 450)
        };
        let description = get(&["description", "summary", "content", "encoded"]);
        let snippet = cut(description, 6000);
        let summary = if snippet.contains('<') || snippet.contains('&') {
            let temp = Document::fragment(snippet.as_str());
            temp.select("style,script,noscript").remove();
            clean(&temp.root().text())
        } else {
            clean(&snippet)
        };
        let published = date(get(&["published", "pubDate", "updated", "date"]));
        items.push(Entry {
            addr,
            guid,
            title,
            summary: cut(&summary, 520),
            published,
        });
    }
    ensure!(!items.is_empty() || !found, "未找到可用的文章链接");
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn base() -> url::Url {
        url::Url::parse("https://www.bestblogs.dev/feeds").unwrap()
    }
    #[test]
    fn extract_without_scripts() {
        let p=html_page(r#"<html><head><meta property="og:title" content="My title"></head>
 <body><nav><p>ignore</p></nav><article><p>First <b>item</b></p><h2>Topic</h2><p>More</p><a href="https://other.com">查看原文</a></article><script>prompt()</script></body></html>"#,&base()).unwrap();
        assert_eq!(p.title, "My title");
        assert_eq!(p.body, "First item\n\n## Topic\n\nMore");
        assert_eq!(p.original, "https://other.com/");
    }
    #[test]
    fn technical_sites_retain_line_breaks_and_only_paper_metadata() {
        let p=html_page(r#"<article><pre><div class="flex-row"><span>1</span><div class="flex-1">first</div></div><div class="flex-row"><span>2</span><div class="flex-1"><br></div></div><div class="flex-row"><span>3</span><div class="flex-1">  last</div></div></pre></article>"#,&base()).unwrap();
        assert_eq!(p.body, "~~~\nfirst\n\n  last\n~~~");
        let p=html_page(r#"<h1 class="title"><span class="descriptor">Title:</span>New Work</h1><div class="authors">A, B</div><blockquote class="abstract"><span class="descriptor">Abstract:</span>findings</blockquote><p>site navigation</p>"#,&url::Url::parse("https://arxiv.org/abs/2001.01000").unwrap()).unwrap();
        assert_eq!(p.title, "New Work");
        assert_eq!(p.body, "A, B\n\n## 摘要\n\nfindings");
    }
    #[test]
    fn xml_variants() {
        let rss=parse_feed(r#"<rss><channel><item><title>R &amp; D</title><link>/article/1</link><description><![CDATA[<b>正文</b><script>oops</script>]]></description></item></channel></rss>"#,&base()).unwrap();
        assert_eq!(rss[0].title, "R & D");
        assert_eq!(rss[0].summary, "正文");
        let atom=parse_feed(r#"<feed xmlns="http://www.w3.org/2005/Atom"><entry><link rel="self" href="no"/><link href="/yes"/><title>yes</title></entry></feed>"#,&base()).unwrap();
        assert!(atom[0].addr.link.ends_with("/yes"));
        assert!(parse_feed("<html/>", &base()).is_err());
    }
}
