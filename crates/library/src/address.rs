use anyhow::{bail, ensure, Result};
use std::net::IpAddr;
use std::{collections::BTreeMap, sync::LazyLock};

// Explicitly verified, unambiguous redirects also apply to pastes while offline.
static VERIFIED: LazyLock<BTreeMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../verified-links.json")).expect("invalid URL alias list")
});
use url::Url;

#[derive(Debug)]
pub struct Address {
    pub link: String,
    pub key: String,
    pub host: String,
    pub kind: &'static str,
    pub status_id: Option<String>,
}

pub fn is_x(host: &str) -> bool {
    [
        "x.com",
        "twitter.com",
        "fxtwitter.com",
        "vxtwitter.com",
        "fixupx.com",
    ]
    .iter()
    .any(|h| host == *h || host.ends_with(&format!(".{h}")))
}

fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => {
            !a.is_private()
                && !a.is_loopback()
                && !a.is_link_local()
                && !a.is_unspecified()
                && !a.is_multicast()
                && !a.is_broadcast()
                && a.octets()[0] != 0
                && a.octets()[0] < 240
                && !(a.octets()[0] == 100 && (64..=127).contains(&a.octets()[1]))
        }
        IpAddr::V6(a) => a
            .to_ipv4_mapped()
            .map(|x| public(x.into()))
            .unwrap_or_else(|| {
                !a.is_loopback()
                    && !a.is_unspecified()
                    && !a.is_multicast()
                    && !a.is_unique_local()
                    && !a.is_unicast_link_local()
            }),
    }
}
pub fn checked(raw: &str) -> Result<Url> {
    ensure!(raw.len() <= 8192, "网址过长");
    let u = Url::parse(raw.trim()).map_err(|_| anyhow::anyhow!("网址格式不正确"))?;
    ensure!(
        matches!(u.scheme(), "http" | "https") && u.username().is_empty() && u.password().is_none(),
        "仅支持不含凭据的 HTTP 或 HTTPS 地址"
    );
    let host = u.host_str().unwrap_or("").trim_end_matches('.');
    if let Ok(ip) = host.trim_matches(&['[', ']'][..]).parse::<IpAddr>() {
        ensure!(public(ip), "不自动处理本机或内网地址");
    } else {
        ensure!(
            host.contains('.')
                && ![".local", ".localhost", ".lan", ".internal", ".home"]
                    .iter()
                    .any(|s| host.ends_with(s)),
            "请使用公开网址"
        );
    }
    Ok(u)
}

pub fn normalize(raw: &str) -> Result<Address> {
    let mut u = checked(raw)?;
    let host = u
        .host_str()
        .unwrap()
        .trim_start_matches("www.")
        .trim_end_matches('.')
        .to_lowercase();
    let parts: Vec<_> = u
        .path()
        .split('/')
        .filter(|s| !s.is_empty())
        .map(String::from)
        .collect();
    if is_x(&host) {
        if let Some(id) = parts
            .windows(2)
            .find(|a| a[0] == "status" || a[0] == "statuses")
            .map(|a| &a[1])
        {
            ensure!(
                id.len() <= 28 && id.chars().all(|n| n.is_ascii_digit()),
                "无法识别帖子 ID"
            );
            let user = parts.first().map(String::as_str).unwrap_or("i");
            let user = if user.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                user
            } else {
                "i"
            };
            return Ok(Address {
                link: format!("https://x.com/{user}/status/{id}"),
                key: format!("x:{id}"),
                host: "x.com".into(),
                kind: "post",
                status_id: Some(id.clone()),
            });
        }
        if let [user, path, id] = parts.as_slice() {
            if matches!(path.as_str(), "article" | "articles")
                && user.len() <= 15
                && user.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
                && id.len() <= 28
                && id.chars().all(|c| c.is_ascii_digit())
            {
                return Ok(Address {
                    link: format!("https://x.com/{user}/{path}/{id}"),
                    key: format!("x-article:{id}"),
                    host: "x.com".into(),
                    kind: "article",
                    status_id: None,
                });
            }
        }
        bail!("请粘贴 X 帖子或文章的链接");
    }
    if (host == "arxiv.org" || host == "export.arxiv.org")
        && parts.len() > 1
        && matches!(parts[0].as_str(), "abs" | "pdf" | "html")
    {
        let s = parts[1..].join("/");
        let id = s.trim_end_matches(".pdf");
        let base = match id.rsplit_once('v') {
            Some((base, v)) if !v.is_empty() && v.chars().all(|c| c.is_ascii_digit()) => base,
            _ => id,
        };
        ensure!(!base.is_empty(), "缺少 arXiv 编号");
        return Ok(Address {
            link: format!("https://arxiv.org/abs/{id}"),
            key: format!("arxiv:{}", base.to_lowercase()),
            host: "arxiv.org".into(),
            kind: "paper",
            status_id: None,
        });
    }
    if matches!(host.as_str(), "doi.org" | "dx.doi.org") {
        return Ok(Address {
            link: format!("https://doi.org{}", u.path()),
            key: format!("doi:{}", u.path().to_lowercase()),
            host: "doi.org".into(),
            kind: "paper",
            status_id: None,
        });
    }
    let clean: Vec<(String, String)> = u
        .query_pairs()
        .filter(|(key, _)| {
            let k = key.to_ascii_lowercase();
            !(k.starts_with("utm_")
                || matches!(
                    k.as_str(),
                    "gclid" | "fbclid" | "msclkid" | "spm" | "igshid"
                )
                || (host == "bestblogs.dev" && k == "entry"))
        })
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    let original_count = u.query_pairs().count();
    if clean.len() != original_count {
        u.set_query(None);
        if !clean.is_empty() {
            u.query_pairs_mut().extend_pairs(clean);
        }
    }
    if let Some(dst) = VERIFIED.get(&u[..url::Position::AfterPath]) {
        let mut new_url = checked(dst)?;
        new_url.set_query(u.query());
        new_url.set_fragment(u.fragment());
        u = new_url;
    }
    let link = u.to_string();
    if !u.fragment().unwrap_or("").starts_with('/') && !u.fragment().unwrap_or("").starts_with('!')
    {
        u.set_fragment(None);
    }
    let kind = if u.path().to_lowercase().ends_with(".pdf") || host.ends_with("openreview.net") {
        "paper"
    } else {
        "article"
    };
    Ok(Address {
        link,
        key: u.to_string(),
        host,
        kind,
        status_id: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn aliases() {
        assert_eq!(normalize("https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents?utm_source=old#section").unwrap().key, "https://www.anthropic.com/research/effective-harnesses-for-long-running-agents");
        for (a, b) in [
            (
                "https://x.com/u/status/1234567891234567891?x=1",
                "https://twitter.com/name/status/1234567891234567891/photo/1",
            ),
            (
                "https://arxiv.org/abs/2310.01234v2",
                "https://arxiv.org/pdf/2310.01234.pdf",
            ),
            ("https://doi.org/10.11/AbC", "https://dx.doi.org/10.11/abc"),
            (
                "https://example.org/?utm_source=foo&q=2#section",
                "https://example.org/?q=2",
            ),
        ] {
            assert_eq!(normalize(a).unwrap().key, normalize(b).unwrap().key);
        }
        assert_ne!(
            normalize("https://a.org/?p=2").unwrap().key,
            normalize("https://a.org/?p=3").unwrap().key
        )
    }
    #[test]
    fn block_unsafe() {
        for s in [
            "file:///tmp/y",
            "javascript:alert(3)",
            "http://0x7f000001",
            "https://test.localhost",
            "http://[::ffff:127.0.0.1]/",
            "https://admin:test@example.com",
            "http://localhost/",
        ] {
            assert!(checked(s).is_err(), "{s}")
        }
    }
}
