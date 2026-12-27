
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};

use super::notes::{dataless, front_matter, unlink};
use super::{Res, store};

const SCHEMA_VERSION: i64 = 1;
const MAX_TEXT: u64 = 256 * 1024;
const BODY_CHARS: usize = 20_000;

const SCHEMA: &str = "
create table if not exists files (
  path text primary key, name text not null, ext text not null, project text not null, size integer not null,
  mtime integer not null, local integer not null, title text, meta text
);
create virtual table if not exists fts using fts5(path unindexed, name, title, meta, body, tokenize = 'unicode61 remove_diacritics 2');
create table if not exists links (src text not null, dst text not null);
create index if not exists links_src on links(src);
create index if not exists links_dst on links(dst);
create table if not exists runs (id integer primary key, started text, ended text, files integer, notes integer, cloud integer, changed integer);
";

pub fn open_at(path: &Path) -> Res<Connection> {
    let (db, v) = store::connect(path)?;
    if v > SCHEMA_VERSION {
        return Err(format!("index.db is from a newer Best Boy (schema {v}); this one only reads it").into());
    }
    if v < SCHEMA_VERSION {
        db.execute_batch(SCHEMA)?;
        db.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    Ok(db)
}

pub fn open() -> Res<Connection> {
    open_at(&super::paths::data_dir().join("index.db"))
}

pub fn project_of(rel: &str) -> String {
    let Some((folder, _)) = rel.split_once('/') else { return String::new() };
    let name = folder.trim_start_matches(|c: char| c.is_ascii_digit()).trim_start_matches(['_', '-', '.']).trim();
    if name.is_empty() { folder.into() } else { name.into() }
}

fn skip_dir(name: &str) -> bool {
    name.starts_with('.') || matches!(name, "node_modules" | "__pycache__" | "Best Boy")
}

fn written(meta: &std::fs::Metadata) -> i64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn links_in(text: &str) -> Vec<String> {
    let mut out = vec![];
    let mut rest = text;
    while let Some(a) = rest.find("[[") {
        rest = &rest[a + 2..];
        let Some(b) = rest.find("]]") else { break };
        let inner = &rest[..b];
        if !inner.contains('\n') && inner.len() < 200 {
            let target = unlink(inner).split('#').next().unwrap_or_default().trim().to_string();
            if !target.is_empty() {
                out.push(target);
            }
        }
        rest = &rest[b + 2..];
    }
    out
}

#[derive(Serialize, Default, Debug, Clone)]
pub struct ScanResult {
    pub files: i64,
    pub notes: i64,
    pub cloud: i64,
    pub changed: i64,
    pub removed: i64,
    pub seconds: f64,
}

pub fn scan(db: &Connection, workspace: &Path) -> Res<ScanResult> {
    let started = std::time::Instant::now();
    let mut r = ScanResult::default();
    let known: std::collections::HashMap<String, (i64, i64)> =
        store::readable_rows(db, "select path, mtime, local from files", [], |x| Ok((x.get(0)?, (x.get(1)?, x.get(2)?))))?.into_iter().collect();
    let mut seen: HashSet<String> = HashSet::with_capacity(known.len());
    let mut unread: Vec<String> = vec![];
    let tx: &Connection = db;
    tx.execute_batch("begin")?;
    let result = (|| -> Res<()> {
    let mut batch = 0usize;
    let mut stack = vec![workspace.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            if dir == workspace {
                return Err("Best Boy cannot read your work folder".into());
            }
            let rel = dir.strip_prefix(workspace).unwrap_or(&dir).to_string_lossy().replace(std::path::MAIN_SEPARATOR, "/");
            unread.push(format!("{rel}/"));
            continue;
        };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let Ok(meta) = std::fs::symlink_metadata(e.path()) else { continue };
            if meta.is_dir() {
                if !skip_dir(&name) {
                    stack.push(e.path());
                }
                continue;
            }
            if !meta.is_file() || name.starts_with('.') || name.starts_with("~$") {
                continue;
            }
            let path = e.path();
            let rel = path.strip_prefix(workspace).unwrap_or(&path).to_string_lossy().replace(std::path::MAIN_SEPARATOR, "/");
            let mtime = written(&meta);
            let local = !dataless(&meta);
            r.files += 1;
            if !local {
                r.cloud += 1;
            }
            seen.insert(rel.clone());
            if known.get(&rel) == Some(&(mtime, local as i64)) {
                continue;
            }
            r.changed += 1;
            batch += 1;
            if batch >= 2000 {
                tx.execute_batch("commit; begin")?;
                batch = 0;
            }
            let ext = Path::new(&name).extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
            let mut title = None;
            let mut meta_text = String::new();
            let mut body = String::new();
            if known.contains_key(&rel) && ext == "md" {
                tx.execute("delete from links where src = ?1", [&rel])?;
            }
            if ext == "md" && local && meta.len() <= MAX_TEXT
                && let Ok(text) = std::fs::read_to_string(&path)
            {
                r.notes += 1;
                let fm = front_matter(&text);
                let pick = |k: &str| fm.get(k).map(|v| v.join(", ")).unwrap_or_default();
                title = fm.get("title").and_then(|v| v.first().cloned()).or_else(|| text.lines().find(|l| l.starts_with("# ")).map(|l| l[2..].trim().to_string()));
                meta_text = ["title", "people", "project", "summary", "tags", "aliases"]
                    .iter()
                    .map(|k| pick(k))
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join(" · ");
                body = text.chars().take(BODY_CHARS).collect();
                for l in links_in(&text) {
                    tx.execute("insert into links(src, dst) values(?1, ?2)", params![rel, l])?;
                }
            }
            let project = project_of(&rel);
            tx.execute(
                "insert into files(path, name, ext, project, size, mtime, local, title, meta) values(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 on conflict(path) do update set name = ?2, ext = ?3, project = ?4, size = ?5, mtime = ?6, local = ?7, title = ?8, meta = ?9",
                params![rel, name, ext, project, meta.len() as i64, mtime, local as i64, title, meta_text],
            )?;
            let rowid: i64 = tx.query_row("select rowid from files where path = ?1", [&rel], |x| x.get(0))?;
            tx.execute("delete from fts where rowid = ?1", [rowid])?;
            let words = rel.replace(['/', '_', '-', '.'], " ");
            tx.execute("insert into fts(rowid, path, name, title, meta, body) values(?6, ?1, ?2, ?3, ?4, ?5)", params![rel, words, title.unwrap_or_default(), meta_text, body, rowid])?;
        }
    }
    for gone in known.keys().filter(|k| !seen.contains(*k) && !unread.iter().any(|u| k.starts_with(u.as_str()))) {
        let rowid: Option<i64> = tx.query_row("select rowid from files where path = ?1", [gone], |x| x.get(0)).optional()?;
        if let Some(id) = rowid {
            tx.execute("delete from fts where rowid = ?1", [id])?;
        }
        tx.execute("delete from files where path = ?1", [gone])?;
        tx.execute("delete from links where src = ?1", [gone])?;
        r.removed += 1;
    }
    r.notes = tx.query_row("select count(*) from files where ext = 'md' and local = 1 and size <= ?1", [MAX_TEXT as i64], |x| x.get(0))?;
    r.seconds = started.elapsed().as_secs_f64();
    tx.execute(
        "insert into runs(started, ended, files, notes, cloud, changed) values(?1, ?2, ?3, ?4, ?5, ?6)",
        params![store::now(), store::now(), r.files, r.notes, r.cloud, r.changed],
    )?;
    Ok(())
    })();
    match result {
        Ok(()) => tx.execute_batch("commit")?,
        Err(e) => {
            let _ = tx.execute_batch("rollback");
            return Err(e);
        }
    }
    Ok(r)
}

#[derive(Serialize, Debug, Clone)]
pub struct Hit {
    pub path: String,
    pub name: String,
    pub project: String,
    pub title: Option<String>,
    pub modified: String,
    pub size: i64,
    pub local: bool,
    pub why: String,
}

pub fn fts_query(q: &str) -> String {
    q.chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .map(|w| if w.chars().count() >= 3 { format!("\"{w}\"*") } else { format!("\"{w}\"") })
        .collect::<Vec<_>>()
        .join(" ")
}

const HIT: &str = "f.path, f.name, f.project, f.title, f.mtime, f.size, f.local";

fn hit(r: &rusqlite::Row, why: &str) -> rusqlite::Result<Hit> {
    Ok(Hit { path: r.get(0)?, name: r.get(1)?, project: r.get(2)?, title: r.get(3)?, modified: store::local_minute_of(r.get(4)?), size: r.get(5)?, local: r.get::<_, i64>(6)? == 1, why: why.into() })
}

fn hit_for(db: &Connection, path: &str, why: &str) -> Option<Hit> {
    db.query_row(&format!("select {HIT} from files f where path = ?1"), [path], |r| hit(r, why)).ok()
}

pub fn find(db: &Connection, q: &str, project: Option<&str>, limit: usize) -> Res<Vec<Hit>> {
    let fq = fts_query(q);
    if fq.is_empty() {
        return Ok(vec![]);
    }
    let sql = format!("select {HIT}, case when f.ext = 'md' then 'note' else 'name' end from fts join files f on f.rowid = fts.rowid where fts match ?1 and (?2 = '' or f.project = ?2) order by bm25(fts, 0.0, 6.0, 4.0, 3.0, 1.0) limit ?3");
    Ok(store::readable_rows(db, &sql, params![fq, project.unwrap_or(""), limit as i64], |r| hit(r, &r.get::<_, String>(7)?))?)
}

pub fn spotlight(workspace: &Path, q: &str, limit: usize) -> Vec<String> {
    if cfg!(windows) { return vec![]; }
    let mut cmd = std::process::Command::new("/usr/bin/mdfind");
    cmd.arg("-onlyin").arg(workspace).arg(q);
    let Ok(out) = super::proc::run(cmd, None, Duration::from_secs(4)) else { return vec![] };
    out.stdout
        .lines()
        .filter_map(|l| Path::new(l).strip_prefix(workspace).ok().map(|p| p.to_string_lossy().to_string()))
        .take(limit)
        .collect()
}

fn hit_from_disk(workspace: &Path, rel: &str) -> Option<Hit> {
    let meta = std::fs::symlink_metadata(workspace.join(rel)).ok().filter(|m| m.is_file())?;
    let name = Path::new(rel).file_name()?.to_string_lossy().to_string();
    Some(Hit { path: rel.into(), name, project: project_of(rel), title: None, modified: store::local_minute_of(written(&meta)), size: meta.len() as i64, local: !dataless(&meta), why: "spotlight".into() })
}

pub fn find_all(db: &Connection, workspace: &Path, q: &str, project: Option<&str>, limit: usize) -> Res<Vec<Hit>> {
    let mut hits = find(db, q, project, limit)?;
    if hits.len() < limit {
        let have: HashSet<String> = hits.iter().map(|h| h.path.clone()).collect();
        for p in spotlight(workspace, q, limit * 2) {
            if have.contains(&p) || hits.len() >= limit {
                continue;
            }
            if let Some(h) = hit_for(db, &p, "spotlight").or_else(|| hit_from_disk(workspace, &p))
                && project.is_none_or(|pr| h.project == pr)
            {
                hits.push(h);
            }
        }
    }
    Ok(hits)
}

#[derive(Serialize)]
pub struct Links {
    pub links_to: Vec<String>,
    pub linked_from: Vec<String>,
}

pub fn links(db: &Connection, path: &str) -> Res<Links> {
    let stem = Path::new(path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let column = |sql: &str, key: &str| store::readable_rows(db, sql, [key], |r| r.get(0));
    Ok(Links { links_to: column("select distinct dst from links where src = ?1 limit 200", path)?, linked_from: column("select distinct src from links where dst = ?1 limit 200", &stem)? })
}

#[derive(Serialize, Default)]
pub struct Stats {
    pub files: i64,
    pub local: i64,
    pub notes: i64,
    pub links: i64,
    pub last_run: Option<String>,
}

pub fn stats(db: &Connection) -> Stats {
    let n = |q: &str| db.query_row(q, [], |r| r.get::<_, i64>(0)).unwrap_or(0);
    let (files, local, notes) = db
        .query_row("select count(*), coalesce(sum(local = 1), 0), coalesce(sum(ext = 'md' and local = 1), 0) from files", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap_or_default();
    Stats {
        files,
        local,
        notes,
        links: n("select count(*) from links"),
        last_run: db.query_row("select ended from runs order by id desc limit 1", [], |r| r.get(0)).ok(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_is_the_first_folder() {
        assert_eq!(project_of("03_Harbour Street/Plans/x.pdf"), "Harbour Street");
        assert_eq!(project_of("2027/a.md"), "2027");
        assert_eq!(project_of("x.pdf"), "");
    }

    #[test]
    fn indexes_names_notes_and_links_and_finds_them() {
        let d = std::env::temp_dir().join(format!("idx-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        for folder in ["Harbour/Plans", "People", "Best Boy"] {
            std::fs::create_dir_all(d.join(folder)).unwrap();
        }
        std::fs::write(d.join("Harbour/Plans/Planting_agreement_signed.pdf"), b"%PDF").unwrap();
        std::fs::write(d.join("Harbour/Pond.md"), "---\ntitle: \"Pond price\"\npeople: [\"[[Priya Shah]]\"]\n---\nAsk about the liner. See [[Priya Shah]].").unwrap();
        std::fs::write(d.join("People/Priya Shah.md"), "# Priya Shah").unwrap();
        std::fs::write(d.join("Best Boy/board.json"), "{}").unwrap();
        let path = std::env::temp_dir().join(format!("idx-db-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let db = open_at(&path).unwrap();
        let r = scan(&db, &d).unwrap();
        assert_eq!((r.files, r.changed), (3, 3), "the board itself is not a document");
        assert_eq!(find(&db, "agreement", None, 10).unwrap()[0].why, "name");
        assert_eq!(find(&db, "liner", None, 10).unwrap()[0].path, "Harbour/Pond.md");
        assert_eq!(find(&db, "agreement", Some("Harbour"), 10).unwrap().len(), 1);
        assert_eq!(links(&db, "People/Priya Shah.md").unwrap().linked_from, ["Harbour/Pond.md"]);
        assert_eq!(scan(&db, &d).unwrap().changed, 0);
        std::fs::remove_file(d.join("Harbour/Plans/Planting_agreement_signed.pdf")).unwrap();
        assert_eq!(scan(&db, &d).unwrap().removed, 1);
        assert!(find(&db, "agreement", None, 10).unwrap().is_empty());
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_newer_schema_is_refused() {
        let path = std::env::temp_dir().join(format!("idx-v-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let db = Connection::open(&path).unwrap();
        db.pragma_update(None, "user_version", 99).unwrap();
        drop(db);
        assert!(open_at(&path).unwrap_err().contains("newer"));
        let _ = std::fs::remove_file(&path);
    }
}
