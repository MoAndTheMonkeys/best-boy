
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;
use std::time::Duration;

use super::{Res, desk, index, mail, proc, store};

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Source {
    pub id: String,
    pub title: String,
    pub state: String,
    pub summary: String,
    pub checked: String,
    pub verified_through: Option<String>,
    pub missing: Option<String>,
    pub need: Option<String>,
    pub window_from: Option<String>,
    pub window_to: Option<String>,
    pub detail: serde_json::Value,
}

fn src(id: &str, title: &str) -> Source {
    Source { id: id.into(), title: title.into(), checked: store::now(), detail: serde_json::Value::Null, ..Default::default() }
}

impl Source {
    fn say(&mut self, state: &str, summary: impl Into<String>) {
        self.state = state.into();
        self.summary = summary.into();
    }

    fn ask(&mut self, state: &str, summary: impl Into<String>, need: &str) {
        self.say(state, summary);
        self.need = Some(need.into());
    }
}

fn age_hours(time: Option<chrono::DateTime<chrono::FixedOffset>>) -> f64 {
    time.map(|t| (chrono::Utc::now() - t.with_timezone(&chrono::Utc)).num_minutes() as f64 / 60.0).unwrap_or(999.0)
}

fn parse_time(s: &str) -> Option<chrono::DateTime<chrono::FixedOffset>> {
    chrono::DateTime::parse_from_rfc3339(s).ok()
}

pub fn probe_desk(workspace: &Path) -> Source {
    let mut s = src("desk", "Board");
    match desk::read(workspace) {
        Err(e) => s.ask("bad", e.0, &format!("Check that {} is still there", desk::desk_dir(workspace).display())),
        Ok(d) => s.say("ok", format!("{} open cards", d.cards.iter().filter(|c| !c.done).count())),
    }
    s
}

pub fn probe_mail(state: &Connection) -> Source {
    let mut s = src("mail", "Mail");
    let boxes = match mail::mailboxes(state) {
        Ok(boxes) if boxes.is_empty() => {
            s.say("off", "No mailbox is connected yet");
            return s;
        }
        Ok(boxes) => boxes,
        Err(e) => {
            s.say("bad", e.0);
            return s;
        }
    };
    s.window_from = boxes.iter().filter_map(|b| b.first.clone()).min();
    s.window_to = boxes.iter().filter_map(|b| b.newest.clone()).max();
    s.verified_through = boxes.iter().map(|b| b.read_at.as_deref().and_then(parse_time).map(store::local_minute)).min().flatten();
    s.summary = boxes.iter().map(|b| format!("{}: {} messages", b.address, b.messages)).collect::<Vec<_>>().join("; ");
    s.detail = serde_json::to_value(&boxes).unwrap_or_default();
    let failed: Vec<String> = boxes.iter().filter_map(|b| b.error.as_ref().map(|e| format!("{}: {e}", b.address))).collect();
    if !failed.is_empty() {
        s.state = "bad".into();
        s.missing = Some(failed.join("\n"));
        s.need = Some("Check the internet connection. If the password changed, connect the mailbox again.".into());
    } else if boxes.iter().any(|b| b.read_at.is_none()) {
        s.state = "warn".into();
        s.missing = Some("The first read is still to come".into());
    } else {
        s.state = "ok".into();
    }
    s
}

pub fn probe_codex() -> Source {
    let mut s = src("codex", "Chat · Codex");
    match super::codex::login() {
        Ok(()) => {
            s.say("ok", "Signed in with ChatGPT");
        }
        Err(reason) => s.ask("bad", "ChatGPT login unavailable", &reason),
    }
    s
}

const SIGN_IN: &str = "Open Terminal, run claude, and sign in the way you prefer: a Claude plan, an API key or a cloud provider";

fn signed_in_with(status: &serde_json::Value) -> String {
    let provider = status["apiProvider"].as_str().unwrap_or("firstParty");
    if provider != "firstParty" {
        return format!("Runs through your cloud provider ({provider}), which bills you");
    }
    match status["apiKeySource"].as_str().filter(|s| *s != "none") {
        Some(source) => format!("Runs on your API key ({source}), which is billed for each use"),
        None => "Signed in with your own account".into(),
    }
}

pub fn probe_engine() -> Source {
    let mut s = src("engine", "Claude Code");
    let mut cmd = Command::new(super::engine_cli::claude_path());
    cmd.args(["auth", "status"]);
    super::engine_cli::scrub(&mut cmd);
    match proc::run(cmd, None, Duration::from_secs(20)) {
        Err(e) => {
            s.ask("bad", "Claude Code is not installed or does not start", "Install Claude Code (claude.com/code). Then open Terminal, run claude, and sign in");
            s.missing = Some(e.0);
        }
        Ok(o) => {
            let v: serde_json::Value = serde_json::from_str(o.stdout.trim()).unwrap_or_default();
            let logged = v["loggedIn"].as_bool().unwrap_or(false);
            let mut ver = Command::new(super::engine_cli::claude_path());
            super::engine_cli::scrub(&mut ver);
            ver.arg("--version");
            let version = proc::run(ver, None, Duration::from_secs(10)).map(|o| o.stdout.trim().to_string()).unwrap_or_default();
            s.detail = serde_json::json!({ "version": version, "authMethod": v["authMethod"], "provider": v["apiProvider"] });
            if logged {
                s.say("ok", format!("{}; {version}", signed_in_with(&v)));
            } else {
                s.ask("bad", "Claude Code is signed out", SIGN_IN);
            }
        }
    }
    s
}

pub fn probe_index(idx: &Res<Connection>, workspace: &Path) -> Source {
    let mut s = src("index", "Document index");
    if std::fs::read_dir(workspace).is_err() {
        s.ask("bad", "Best Boy cannot read your work folder", &format!("Check that {} exists and that Best Boy may open it", workspace.display()));
        return s;
    }
    let i = match idx {
        Ok(i) => i,
        Err(e) => {
            s.state = "bad".into();
            s.summary = e.0.clone();
            return s;
        }
    };
    let st = index::stats(i);
    s.summary = if st.last_run.is_none() {
        "Your work folder is not read yet".into()
    } else if st.files == 0 {
        "Your work folder has no files yet".into()
    } else {
        format!("{} files ({} on this device), {} notes with text, {} links", st.files, st.local, st.notes, st.links)
    };
    let last_run = st.last_run.as_deref().and_then(parse_time);
    s.window_to = last_run.map(store::local_minute);
    let hours = age_hours(last_run);
    s.state = if hours > 0.5 { "warn" } else { "ok" }.into();
    if hours > 0.5 && last_run.is_some() {
        s.missing = Some(format!("Last indexed {} min ago", (hours * 60.0).round()));
    }
    s.detail = serde_json::to_value(&st).unwrap_or_default();
    s
}

pub fn save(db: &Connection, s: &Source) {
    let _ = db.execute(
        "insert into sources(id, title, state, summary, checked, verified_through, missing, need, window_from, window_to, detail) values(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)
         on conflict(id) do update set title=?2, state=?3, summary=?4, checked=?5, verified_through=?6, missing=?7, need=?8, window_from=?9, window_to=?10, detail=?11",
        params![s.id, s.title, s.state, s.summary, s.checked, s.verified_through, s.missing, s.need, s.window_from, s.window_to, s.detail.to_string()],
    );
}

const ORDER: &[&str] = &["engine", "codex", "mail", "desk", "index"];

pub fn list(db: &Connection) -> Vec<Source> {
    let mut out = store::readable_rows(
        db,
        "select id, title, state, coalesce(summary,''), coalesce(checked,''), verified_through, missing, need, window_from, window_to, coalesce(detail,'null') from sources",
        [],
        |r| {
            Ok(Source {
                id: r.get(0)?,
                title: r.get(1)?,
                state: r.get(2)?,
                summary: r.get(3)?,
                checked: r.get(4)?,
                verified_through: r.get(5)?,
                missing: r.get(6)?,
                need: r.get(7)?,
                window_from: r.get(8)?,
                window_to: r.get(9)?,
                detail: serde_json::from_str(&r.get::<_, String>(10)?).unwrap_or_default(),
            })
        },
    )
    .unwrap_or_default();
    out.sort_by_key(|s| ORDER.iter().position(|x| *x == s.id).unwrap_or(99));
    out
}

pub fn pending_provider(id: &str, title: &str) -> Source {
    Source {
        id: id.into(),
        title: title.into(),
        state: "warn".into(),
        summary: format!("Waiting for the first {title} login check"),
        need: Some("Check every source now or wait for the next scheduled check.".into()),
        ..Default::default()
    }
}

pub fn for_work(mut rows: Vec<Source>, model: &str, jobs: &[super::jobs::Job]) -> Vec<Source> {
    use super::engine_cli::ChatModel;
    use super::jobs;
    let astra = ChatModel::parse(model) == Ok(ChatModel::Astra);
    let scheduled = jobs.iter().any(|j| {
        j.enabled
            && (j.id == jobs::SWEEP
                || (j.id.starts_with(jobs::CUSTOM_PREFIX)
                    && jobs::parse_custom(j.detail.as_deref()).is_some_and(|spec| spec.mode == "prompt")))
    });
    rows.retain_mut(|s| match s.id.as_str() {
        "engine" => {
            s.title = match (astra, scheduled) {
                (true, _) => "Scheduled AI · Claude Code",
                (false, true) => "Chat and scheduled AI · Claude Code",
                (false, false) => "Chat · Claude Code",
            }
            .into();
            !astra || scheduled
        }
        "codex" => astra,
        _ => true,
    });
    if (!astra || scheduled) && !rows.iter().any(|s| s.id == "engine") {
        rows.insert(0, pending_provider("engine", "Claude Code"));
    }
    if astra && !rows.iter().any(|s| s.id == "codex") {
        rows.insert(0, pending_provider("codex", "Codex"));
    }
    rows
}

pub fn worst(sources: &[Source]) -> &'static str {
    let rank = |s: &str| match s {
        "bad" => 3,
        "warn" => 2,
        "ok" => 1,
        _ => 0,
    };
    match sources.iter().map(|s| rank(&s.state)).max().unwrap_or(0) {
        3 => "bad",
        2 => "warn",
        1 => "ok",
        _ => "off",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_worst_state_ignores_sources_the_app_does_not_read() {
        let s = |st: &str| Source { state: st.into(), ..Default::default() };
        assert_eq!(worst(&[s("ok"), s("off")]), "ok");
        assert_eq!(worst(&[s("ok"), s("warn"), s("off")]), "warn");
        assert_eq!(worst(&[s("bad"), s("warn")]), "bad");
        assert_eq!(worst(&[s("off")]), "off");
    }

    #[test]
    fn mail_is_off_until_a_mailbox_is_connected() {
        let db = Connection::open_in_memory().unwrap();
        assert_eq!(probe_mail(&db).state, "off");
    }

    #[test]
    fn an_empty_folder_is_fine_and_a_lost_one_is_not() {
        let d = std::env::temp_dir().join(format!("empty-folder-{}", std::process::id()));
        let work = d.join("work");
        std::fs::create_dir_all(&work).unwrap();
        let state = |i: &Res<Connection>| probe_index(i, &work).state;
        let i = index::open_at(&d.join("index.db"));
        assert_eq!(state(&i), "warn", "not read yet");
        index::scan(i.as_ref().unwrap(), &work).unwrap();
        assert_eq!(state(&i), "ok", "read, and empty");
        std::fs::write(work.join("plan.md"), "Pond").unwrap();
        index::scan(i.as_ref().unwrap(), &work).unwrap();
        std::fs::remove_dir_all(&work).unwrap();
        assert!(index::scan(i.as_ref().unwrap(), &work).is_err());
        assert_eq!(index::stats(i.as_ref().unwrap()).files, 1, "a lost folder keeps what was read");
        assert_eq!(state(&i), "bad", "lost");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn the_screen_says_who_pays_for_claude_code() {
        let said = |v: serde_json::Value| signed_in_with(&v);
        assert_eq!(said(serde_json::json!({"apiProvider":"firstParty","authMethod":"claude.ai"})), "Signed in with your own account");
        assert!(said(serde_json::json!({"apiProvider":"firstParty","apiKeySource":"ANTHROPIC_API_KEY"})).contains("API key (ANTHROPIC_API_KEY), which is billed"));
        assert!(said(serde_json::json!({"apiProvider":"bedrock"})).contains("cloud provider (bedrock)"));
    }
}
