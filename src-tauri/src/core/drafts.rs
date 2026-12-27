use std::path::Path;

use super::{Res, desk::Draft, mail};

pub fn percent_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

pub fn dry() -> bool {
    std::env::var_os("BEST_BOY_DRY").is_some()
}

#[derive(Debug, PartialEq)]
pub enum Source {
    Web(String),
    File(String),
    Mail(String),
}

const DOCUMENTS: &[&str] = &["md", "txt", "pdf", "doc", "docx", "rtf", "pages", "xls", "xlsx", "csv", "numbers", "ppt", "pptx", "key", "png", "jpg", "jpeg", "webp", "gif", "heic", "tif", "tiff", "mp4", "mov", "m4v", "mp3", "m4a", "wav", "aac", "eml"];

impl Source {
    pub fn parse(link: &str) -> Res<Self> {
        let link = link.trim();
        if link.starts_with("https://") {
            return Ok(Self::Web(link.into()));
        }
        if let Some(id) = link.strip_prefix("mail:") {
            return if id.trim().is_empty() { Err("A mail link needs the message's id".into()) } else { Ok(Self::Mail(id.into())) };
        }
        if link.is_empty() || link.contains("://") || Path::new(link).is_absolute() {
            return Err("A link is a path inside the workspace, an https address or mail:<message id>".into());
        }
        Ok(Self::File(link.into()))
    }
}

fn open(target: &str, reveal: bool) -> Res<()> {
    if cfg!(windows) {
        return Err("Opening a source is not available on Windows yet".into());
    }
    let mut cmd = std::process::Command::new("/usr/bin/open");
    if reveal {
        cmd.arg("-R");
    }
    if !cmd.arg(target).status()?.success() {
        return Err("This Mac could not open it".into());
    }
    Ok(())
}

pub fn open_source(workspace: &Path, link: &str) -> Res<String> {
    let (target, reveal, said) = match &Source::parse(link)? {
        Source::Web(url) => (url.clone(), false, "Opened in the browser"),
        Source::Mail(id) => (mail::address_of(&mail::open_store()?, id)?, false, "Opened the message"),
        Source::File(rel) => {
            let path = super::paths::inside(workspace, rel)?;
            if !path.exists() {
                return Err(format!("{rel} is no longer there").into());
            }
            let path = path.canonicalize()?;
            let known = path.extension().is_some_and(|x| DOCUMENTS.contains(&x.to_string_lossy().to_lowercase().as_str()));
            (path.to_string_lossy().to_string(), !known, if known { "Opened the file" } else { "Shown in Finder" })
        }
    };
    if dry() {
        return Ok(format!("(demo) {said}"));
    }
    open(&target, reveal)?;
    Ok(said.into())
}

pub fn mailto(draft: &Draft) -> Res<String> {
    let people = |list: &[String]| list.iter().map(|x| percent_encode(x.trim()).replace("%40", "@")).collect::<Vec<_>>().join(",");
    if draft.to.iter().all(|x| !x.contains('@')) {
        return Err("This draft has no email address yet. Edit it and add one.".into());
    }
    let mut url = format!("mailto:{}?subject={}&body={}", people(&draft.to), percent_encode(&draft.subject), percent_encode(&draft.text));
    if !draft.cc.is_empty() {
        url.push_str(&format!("&cc={}", people(&draft.cc)));
    }
    Ok(url)
}

pub fn open_email(draft: &Draft) -> Res<String> {
    let url = mailto(draft)?;
    if !dry() {
        open(&url, false)?;
    }
    Ok("Opened in your mail app. Check it and press Send yourself.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_draft_opens_with_every_field_and_text_cannot_add_one() {
        let draft = Draft { to: vec!["a+b@example.com".into()], cc: vec!["c@example.com".into()], subject: "R&D".into(), text: "مرحبا\n1&bcc=x@example.com".into(), ..Default::default() };
        let url = mailto(&draft).unwrap();
        assert!(url.starts_with("mailto:a%2Bb@example.com?subject=R%26D&body=%D9%85"));
        assert!(url.ends_with("%0A1%26bcc%3Dx%40example.com&cc=c@example.com"));
        assert!(mailto(&Draft { to: vec!["Sara".into()], ..draft }).unwrap_err().contains("no email address"));
    }

    #[test]
    fn a_link_opens_one_known_place_and_nothing_else() {
        assert_eq!(Source::parse("https://example.com/a").unwrap(), Source::Web("https://example.com/a".into()));
        assert_eq!(Source::parse("mail:m1@example.com").unwrap(), Source::Mail("m1@example.com".into()));
        assert_eq!(Source::parse("Garden/a.md").unwrap(), Source::File("Garden/a.md".into()));
        for bad in ["", "http://example.com", "file:///etc/hosts", "javascript://x", "/etc/hosts", "mail:"] {
            assert!(Source::parse(bad).is_err(), "{bad}");
        }
        assert!(open_source(Path::new("/nonexistent"), "../etc/hosts").unwrap_err().contains("outside"));
        assert!(open_source(Path::new("/nonexistent"), "gone.pdf").unwrap_err().contains("no longer there"));
    }
}
