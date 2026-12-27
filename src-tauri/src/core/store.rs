use rusqlite::{Connection, ErrorCode, OptionalExtension, Params, Row, params};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::time::{Duration, Instant};

use super::Res;

const SCHEMA: &str = "
create table if not exists settings (key text primary key, value text not null);
create table if not exists jobs (
  id text primary key, title text not null, kind text not null, every_min integer, at text,
  enabled integer not null default 1, last_run text, next_run text, state text not null default 'idle',
  last_result text, created_by text not null default 'app', detail text
);
create table if not exists runs (
  id integer primary key, job_id text not null, started text not null, ended text, ok integer,
  summary text
);
create index if not exists runs_job on runs(job_id, started);
create table if not exists audit (
  id integer primary key, ts text not null, actor text not null, tool text not null, args text, result text, docs text
);
create index if not exists audit_ts on audit(ts);
create table if not exists chat (id integer primary key, ts text not null, role text not null, text text not null, thread text not null default 'main');
create index if not exists chat_thread on chat(thread, id);
create table if not exists cutoffs (channel text primary key, through text not null, by text not null, at text not null, note text);
create table if not exists sources (
  id text primary key, title text not null, state text not null, summary text, checked text,
  verified_through text, missing text, need text, window_from text, window_to text, detail text
);
create table if not exists workflow_checkpoint (thread text primary key, payload text not null);
create table if not exists heartbeat (who text primary key, ts text not null, pid integer, detail text);
";

pub fn now() -> String {
    chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

pub fn local_minute(t: impl Into<chrono::DateTime<chrono::Local>>) -> String {
    t.into().format("%Y-%m-%d %H:%M").to_string()
}

pub fn local_minute_of(unix: i64) -> String {
    chrono::DateTime::from_timestamp(unix, 0).map(local_minute).unwrap_or_default()
}

pub fn parse_minute(text: &str) -> Option<chrono::NaiveDateTime> {
    chrono::NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M").ok()
}

pub fn parse_minute_or_day(text: &str) -> Option<chrono::NaiveDateTime> {
    parse_minute(text).or_else(|| chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()?.and_hms_opt(0, 0, 0))
}

const SCHEMA_VERSION: i64 = 1;

const BUSY_WAIT: Duration = Duration::from_secs(5);

fn use_wal(db: &Connection) -> rusqlite::Result<()> {
    let deadline = Instant::now() + BUSY_WAIT;
    loop {
        match db.pragma_update(None, "journal_mode", "WAL") {
            Err(e) if e.sqlite_error_code() == Some(ErrorCode::DatabaseBusy) && Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(5));
            }
            result => return result,
        }
    }
}

pub fn connect(path: &Path) -> Res<(Connection, i64)> {
    let db = Connection::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    db.busy_timeout(BUSY_WAIT)?;
    use_wal(&db)?;
    let schema = db.query_row("pragma user_version", [], |r| r.get(0))?;
    Ok((db, schema))
}

pub fn open_at(path: &Path) -> Res<Connection> {
    let (db, v) = connect(path)?;
    db.pragma_update(None, "synchronous", "NORMAL")?;
    if v > SCHEMA_VERSION {
        return Err(format!("state.db is from a newer Best Boy (schema {v}); update this copy").into());
    }
    if v < SCHEMA_VERSION {
        let tx = db.unchecked_transaction()?;
        tx.execute_batch(SCHEMA)?;
        tx.pragma_update(None, "user_version", SCHEMA_VERSION)?;
        tx.commit()?;
    }
    Ok(db)
}

pub fn open() -> Res<Connection> {
    open_at(&super::paths::data_dir().join("state.db"))
}

pub fn backup() -> Res<()> {
    let dir = super::paths::data_dir();
    backup_to(&open()?, &dir.join("state-before-update.db"))
}

fn backup_to(db: &Connection, kept: &Path) -> Res<()> {
    let fresh = kept.with_extension("partial");
    let _ = std::fs::remove_file(&fresh);
    db.execute("vacuum into ?1", [fresh.to_string_lossy()])?;
    Ok(std::fs::rename(&fresh, kept)?)
}

pub fn rows<T>(db: &Connection, sql: &str, args: impl Params, map: impl FnMut(&Row) -> rusqlite::Result<T>) -> rusqlite::Result<Vec<T>> {
    db.prepare(sql)?.query_map(args, map)?.collect()
}

pub fn readable_rows<T>(
    db: &Connection,
    sql: &str,
    args: impl Params,
    map: impl FnMut(&Row) -> rusqlite::Result<T>,
) -> rusqlite::Result<Vec<T>> {
    Ok(db.prepare(sql)?.query_map(args, map)?.flatten().collect())
}

pub fn get(db: &Connection, key: &str) -> Option<String> {
    db.query_row("select value from settings where key = ?", [key], |r| r.get(0)).ok()
}

pub fn set(db: &Connection, key: &str, value: &str) -> Res<()> {
    db.execute(
        "insert into settings(key, value) values(?1, ?2) on conflict(key) do update set value = ?2",
        params![key, value],
    )?;
    Ok(())
}

pub fn get_num(db: &Connection, key: &str, default: i64) -> i64 {
    get(db, key).and_then(|v| v.parse().ok()).unwrap_or(default)
}

pub fn get_bool(db: &Connection, key: &str) -> bool {
    get(db, key).as_deref() == Some("true")
}

pub fn audit(db: &Connection, actor: &str, tool: &str, args: &Value, result: &str, docs: &[String]) {
    let _ = db.execute(
        "insert into audit(ts, actor, tool, args, result, docs) values(?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            now(),
            actor,
            tool,
            args.to_string(),
            truncate(result, 400),
            serde_json::to_string(docs).unwrap_or_default()
        ],
    );
}

pub fn truncate(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        s.to_string()
    } else {
        format!("{}…", s.chars().take(n).collect::<String>())
    }
}

#[derive(Serialize)]
pub struct AuditRow {
    pub id: i64,
    pub ts: String,
    pub actor: String,
    pub tool: String,
    pub args: String,
    pub result: String,
    pub docs: Vec<String>,
}

pub fn audit_list(db: &Connection, limit: i64, query: &str) -> Res<Vec<AuditRow>> {
    let like = format!("%{query}%");
    Ok(rows(
        db,
        "select id, ts, actor, tool, coalesce(args,''), coalesce(result,''), coalesce(docs,'[]') from audit where (?1 = '' or tool like ?2 or args like ?2 or docs like ?2 or actor like ?2) order by id desc limit ?3",
        params![query, like, limit],
        |r| {
            Ok(AuditRow {
                id: r.get(0)?,
                ts: r.get(1)?,
                actor: r.get(2)?,
                tool: r.get(3)?,
                args: r.get(4)?,
                result: r.get(5)?,
                docs: serde_json::from_str(&r.get::<_, String>(6)?).unwrap_or_default(),
            })
        },
    )?)
}

pub fn beat(db: &Connection, who: &str, detail: &str) {
    let _ = db.execute(
        "insert into heartbeat(who, ts, pid, detail) values(?1, ?2, ?3, ?4) on conflict(who) do update set ts = ?2, pid = ?3, detail = ?4",
        params![who, now(), std::process::id(), detail],
    );
}

pub fn heartbeat(db: &Connection, who: &str) -> Option<(String, i64, String)> {
    db.query_row("select ts, pid, coalesce(detail,'') from heartbeat where who = ?", [who], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?))
    })
    .ok()
}

#[derive(Serialize, Clone)]
pub struct ChatMsg {
    pub id: i64,
    pub ts: String,
    pub role: String,
    pub text: String,
}

pub fn workflow_load(db: &Connection, thread: &str) -> Res<Option<String>> {
    Ok(db
        .query_row("select payload from workflow_checkpoint where thread=?1", [thread], |r| r.get(0))
        .optional()?)
}

pub fn workflow_save(db: &Connection, thread: &str, value: &str) -> Res<()> {
    if thread.trim().is_empty() {
        return Err("Choose a conversation before saving progress.".into());
    }
    if value.len() > 4 * 1024 * 1024 {
        db.execute(
            "update workflow_checkpoint set payload=?1 where thread=?2",
            params![r#"{"oversize":true}"#, thread],
        )?;
        return Err("A workflow needs a conversation and at most 4 MB of saved progress".into());
    }
    let data: Value = serde_json::from_str(value)?;
    match data["status"].as_str() {
        Some("complete" | "dismissed") => db.execute("delete from workflow_checkpoint where thread=?1", [thread]),
        Some("running" | "paused") => db.execute(
            "insert into workflow_checkpoint(thread,payload) values(?1,?2) on conflict(thread) do update set payload=excluded.payload",
            params![thread, value],
        ),
        _ => return Err("Unknown workflow state".into()),
    }?;
    Ok(())
}

pub fn chat_add(db: &Connection, role: &str, text: &str, thread: &str) -> Res<i64> {
    db.execute(
        "insert into chat(ts, role, text, thread) values(?1, ?2, ?3, ?4)",
        params![now(), role, text, thread],
    )?;
    Ok(db.last_insert_rowid())
}

pub fn chat_list(db: &Connection, thread: &str, limit: i64, before: Option<i64>) -> Res<Vec<ChatMsg>> {
    Ok(rows(
        db,
        "select id, ts, role, text from (select * from chat where thread=?1 and id<?3 order by id desc limit ?2) order by id",
        params![thread, limit, before.unwrap_or(i64::MAX)],
        |r| {
            Ok(ChatMsg {
                id: r.get(0)?,
                ts: r.get(1)?,
                role: r.get(2)?,
                text: r.get(3)?,
            })
        },
    )?)
}

#[derive(Serialize)]
pub struct ChatThread {
    pub id: String,
    pub title: String,
    pub ts: String,
}

pub fn chat_threads(db: &Connection) -> Res<Vec<ChatThread>> {
    Ok(rows(
        db,
        "select c.thread, coalesce((select substr(m.text,1,84) from chat m where m.thread=c.thread and m.role='me' order by m.id limit 1),'Conversation'), c.ts
         from chat c join (select max(id) as latest from chat group by thread) on c.id=latest order by c.id desc",
        [],
        |r| {
            Ok(ChatThread {
                id: r.get(0)?,
                title: r.get(1)?,
                ts: r.get(2)?,
            })
        },
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_replaces_the_last_one_and_holds_everything_written() {
        let dir = std::env::temp_dir().join(format!("store-backup-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let kept = dir.join("kept.db");
        let db = open_at(&dir.join("state.db")).unwrap();
        for text in ["first", "second"] {
            chat_add(&db, "me", text, "main").unwrap();
            backup_to(&db, &kept).unwrap();
        }
        drop(db);
        let copy = open_at(&kept).unwrap();
        assert_eq!(chat_list(&copy, "main", 10, None).unwrap().len(), 2);
        drop(copy);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn each_conversation_keeps_its_own_history() {
        let path = std::env::temp_dir().join(format!("chat-{}.db", std::process::id()));
        let db = open_at(&path).unwrap();
        chat_add(&db, "me", "Initial request", "main").unwrap();
        chat_add(&db, "me", "Second request", "second").unwrap();
        chat_add(&db, "assistant", "Late reply", "main").unwrap();
        drop(db);
        let db = open_at(&path).unwrap();
        let threads = chat_threads(&db).unwrap();
        assert_eq!((threads.len(), threads[0].title.as_str()), (2, "Initial request"));
        assert_eq!(chat_list(&db, "main", 1, None).unwrap()[0].text, "Late reply");
        assert_eq!(chat_list(&db, "main", 1, Some(3)).unwrap()[0].text, "Initial request");
        assert_eq!(chat_list(&db, "second", 300, None).unwrap().len(), 1);
        drop(db);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn checkpoint_is_durable_and_scoped() {
        let path = std::env::temp_dir().join(format!("workflow-{}.db", std::process::id()));
        let db = open_at(&path).unwrap();
        let value = r#"{"status":"running","outputs":["done",null]}"#;
        workflow_save(&db, "first", value).unwrap();
        drop(db);
        let db = open_at(&path).unwrap();
        assert_eq!(workflow_load(&db, "first").unwrap().as_deref(), Some(value));
        assert!(workflow_load(&db, "second").unwrap().is_none());
        assert!(workflow_save(&db, "first", "{}").is_err());
        assert!(workflow_save(&db, "first", &"a".repeat(4194305)).is_err());
        assert_eq!(workflow_load(&db, "first").unwrap().as_deref(), Some(r#"{"oversize":true}"#));
        workflow_save(&db, "first", r#"{"status":"complete"}"#).unwrap();
        assert!(workflow_load(&db, "first").unwrap().is_none());
        drop(db);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn the_first_launch_survives_many_openers_at_once() {
        let dir = std::env::temp_dir().join(format!("first-launch-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let refused: Vec<String> = (0..100)
            .flat_map(|round| {
                let path = dir.join(format!("{round}.db"));
                let gate = std::sync::Barrier::new(8);
                std::thread::scope(|s| {
                    let openers: Vec<_> = (0..8)
                        .map(|n| {
                            let (gate, path) = (&gate, &path);
                            s.spawn(move || {
                                gate.wait();
                                std::thread::sleep(std::time::Duration::from_micros(n * (round % 20) * 50));
                                open_at(path).and_then(|db| (0..n).try_for_each(|k| set(&db, &k.to_string(), "held"))).err().map(|e| format!("{e:?}"))
                            })
                        })
                        .collect();
                    openers.into_iter().filter_map(|o| o.join().unwrap()).collect::<Vec<_>>()
                })
            })
            .collect();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(refused.is_empty(), "{} refused, first: {}", refused.len(), refused[0]);
    }

    #[test]
    fn two_processes_write_without_locking_errors() {
        let path = std::env::temp_dir().join(format!("state-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        open_at(&path).unwrap();
        let handles: Vec<_> = (0..4)
            .map(|t| {
                let path = path.clone();
                std::thread::spawn(move || {
                    let db = open_at(&path).unwrap();
                    for i in 0..100 {
                        audit(&db, "test", &format!("t{t}"), &serde_json::json!({ "i": i }), "ok", &[]);
                        set(&db, &format!("k{t}"), &i.to_string()).unwrap();
                    }
                })
            })
            .collect();
        for h in handles {
            h.join().unwrap();
        }
        let db = open_at(&path).unwrap();
        let n: i64 = db.query_row("select count(*) from audit", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 400);
        assert_eq!(get(&db, "k3").as_deref(), Some("99"));
        assert_eq!(audit_list(&db, 5, "t2").unwrap().len(), 5);
        for ext in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{ext}", path.display()));
        }
    }
}
