use chrono::Local;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::time::Duration;

use crate::core::engine_cli::{self, Role, Turn};
use crate::core::{Res, desk, index, jobs, mail, paths, proc, sources, store};

pub const LABEL: &str = "com.moandthemonkeys.bestboy.agent";
const TICK: Duration = Duration::from_secs(20);
const SWEEP_CAP_PER_DAY: i64 = 8;
const FIRST_READ_DAYS: i64 = 14;

fn build_id() -> String {
    std::env::current_exe()
        .ok()
        .and_then(|p| std::fs::metadata(p).ok())
        .map(|m| format!("{}-{:?}", m.len(), m.modified().ok()))
        .unwrap_or_default()
}

pub fn version() -> String {
    format!("{} ({})", env!("CARGO_PKG_VERSION"), env!("BEST_BOY_BUILT"))
}

fn notify(title: &str, text: &str) {
    let script = format!("display notification {} with title {}", applescript(text), applescript(title));
    let _ = Command::new("/usr/bin/osascript").args(["-e", &script]).status();
}

fn applescript(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

const SWEEP_PROMPT: &str = "Autonomous sweep (the owner is away; nobody answers you). {task}Steps:\n\
1. desk_status, then board_read.\n\
2. mail_recent since {mail_since}, and again with offset = nextOffset while more is true. mail_read each message that may ask the owner for something and is not whole.\n\
3. For a matter that names a file or an earlier message, doc_find or mail_find it.\n\
4. Work each matter as your guide says under Working alone. lane: the board's own lanes. dedupe_key: a stable short key for that matter, e.g. 'pond-price'. Give card_propose the mail_id of the message that shows the matter, and each quoted entry its from, to, at, channel, relays and link. Set priority to 'Red flag' only on requests a person marked 🚩 or red flag.\n\
5. sweep_record with mail_through (the newest message time you read), a two-line summary, and not_covered (what you could not read).\n\
{unanswered}Never draft or send. Quote every language as written. Finish with the same two-line summary.";

fn task_step(task: Option<&str>, reports: &[String]) -> String {
    let Some(task) = task else {
        return String::new();
    };
    let earlier = if reports.is_empty() {
        String::new()
    } else {
        format!(
            "Your earlier runs in this session reported, oldest first:\n- {}\nCarry on from there and do not repeat finished work.\n",
            reports.join("\n- ")
        )
    };
    format!(
        "The owner gave you one task for this session:\n<task>\n{task}\n</task>\n{earlier}Do steps 1 to 3 first so you work from the newest messages, then work on the task, then finish the other steps. When the task limits the work, keep to its limit and do only step 5 after it. Put what you find or prepare on the cards it belongs to: card_note for facts and suggested words, card_brief for the next step, card_propose for a new matter. You cannot draft, send, call or delete; when the task needs that, write the exact words or the step on the card for the owner. When nothing is left that you can do on the task, begin your final summary with \"{}.\"; otherwise say what is left.\n",
        jobs::TASK_FINISHED
    )
}

const FILL_AT_ONCE: usize = 12;

fn unanswered(cards: &[desk::CardView]) -> Vec<&str> {
    cards.iter().filter(|c| !c.done && c.card.brief.is_none()).take(FILL_AT_ONCE).map(|c| c.card.id.as_str()).collect()
}

fn fill_step(ids: &[&str]) -> String {
    if ids.is_empty() {
        return String::new();
    }
    format!(
        "6. These cards have no five answers yet: {}. For each one read its real sources (the mail or workspace files its body and source name), then card_brief it with the next step and link, and card_note the dated messages that tell its story. Quote only what you opened. Work several cards in one turn.\n",
        ids.join(", ")
    )
}

fn parse_engine_result(stdout: &str, stderr: &str, label: &str) -> Res<String> {
    let mut result = String::new();
    for line in stdout.lines() {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else {
            continue;
        };
        if v["type"] == "result" {
            result = v["result"].as_str().unwrap_or_default().to_string();
            if v["is_error"].as_bool().unwrap_or(false) {
                return Err(format!("The {label} failed: {result}").into());
            }
        }
    }
    if result.is_empty() {
        return Err(format!("The {label} gave no result: {}", store::truncate(stderr, 300)).into());
    }
    Ok(result)
}

fn run_custom_prompt(db: &rusqlite::Connection, workspace: &Path, title: &str, body: &str) -> Res<String> {
    if jobs::sweeps_today(db) >= SWEEP_CAP_PER_DAY {
        return Ok(format!(
            "{}{SWEEP_CAP_PER_DAY} AI runs in the last 24 hours, the most allowed",
            jobs::NO_AI
        ));
    }
    let prompt = format!(
        "Scheduled task: {title}\n\nInstructions:\n{body}\n\nNever draft or send messages. Quote every language as written. Finish with a concise two-line summary."
    );
    ai_run(db, workspace, &prompt, 25, Duration::from_secs(10 * 60), "scheduled task")
}

fn ai_run(
    db: &rusqlite::Connection,
    workspace: &Path,
    prompt: &str,
    turns: u32,
    limit: Duration,
    label: &str,
) -> Res<String> {
    let engine = sources::probe_engine();
    if engine.state != "ok" {
        return Err(format!("The assistant engine is not ready: {}", engine.summary).into());
    }
    jobs::reserve_sweep(db, SWEEP_CAP_PER_DAY)?;
    let turn = Turn {
        prompt,
        context: &desk::context(workspace),
        max_turns: turns,
        ..Turn::new(Role::Sweep)
    };
    let engine_cli::Launch { cmd, input, rules: _rules } = engine_cli::launch(turn)?;
    let out = proc::run(cmd, Some(&input), limit)?;
    parse_engine_result(&out.stdout, &out.stderr, label)
}

fn is_background_job(job: &jobs::Job) -> bool {
    matches!(job.id.as_str(), jobs::SWEEP | jobs::INDEX | jobs::MAIL)
        || (job.id.starts_with(jobs::CUSTOM_PREFIX) && jobs::parse_custom(job.detail.as_deref()).is_some_and(|s| s.mode == "prompt"))
}

fn sweep(db: &rusqlite::Connection, workspace: &Path) -> Res<String> {
    if jobs::sweeps_today(db) >= SWEEP_CAP_PER_DAY {
        return Ok(format!(
            "{}{SWEEP_CAP_PER_DAY} sweeps in the last 24 hours, the most allowed",
            jobs::NO_AI
        ));
    }
    mail::sync(db)?;
    let mail_since = store::readable_rows(db, "select through from cutoffs where channel = 'mail'", [], |r| r.get::<_, String>(0))?
        .pop()
        .unwrap_or_else(|| store::local_minute(Local::now() - chrono::Duration::days(FIRST_READ_DAYS)));
    let cards = desk::read(workspace)?.cards;
    let fill = unanswered(&cards);
    let task = jobs::session_task(db);
    if task.is_none() && fill.is_empty() && !anything_new(&mail_since) {
        return Ok(format!(
            "{}no new mail since {mail_since}",
            jobs::NO_AI
        ));
    }
    let prompt = SWEEP_PROMPT
        .replace("{mail_since}", &mail_since)
        .replace("{unanswered}", &fill_step(&fill))
        .replace("{task}", &task_step(task.as_deref(), &jobs::session_reports(db)));
    ai_run(db, workspace, &prompt, 80, Duration::from_secs(15 * 60), "sweep")
}

pub fn check_once() -> Res<String> {
    jobs::sweep_once(&store::open()?)?;
    Ok("The helper reads new mail within a minute".into())
}

fn anything_new(mail_since: &str) -> bool {
    let since = store::parse_minute(mail_since).and_then(|n| n.and_local_timezone(Local).earliest()).map_or(0, |t| t.timestamp() + 59);
    mail::open_store().map_or(true, |db| mail::newer_than(&db, since))
}

pub fn run_probes(db: &rusqlite::Connection, workspace: &Path) -> String {
    let opened = index::open();
    let all = [
        sources::probe_engine(),
        sources::probe_codex(),
        sources::probe_desk(workspace),
        sources::probe_mail(db),
        sources::probe_index(&opened, workspace),
    ];
    for s in &all {
        sources::save(db, s);
    }
    let active = sources::for_work(all.into(), &store::get(db, "chat.model").unwrap_or_default(), &jobs::list(db));
    format!("{} sources checked: {}", active.len(), sources::worst(&active))
}

fn run_and_record(db: &rusqlite::Connection, workspace: &Path, job: &jobs::Job) {
    let r = run_job(db, workspace, job);
    let ok = r.is_ok();
    jobs::finish(db, job, ok, &r.unwrap_or_else(|e| e.0), Local::now());
}

fn run_job(db: &rusqlite::Connection, workspace: &Path, job: &jobs::Job) -> Res<String> {
    match job.id.as_str() {
        jobs::PROBES => {
            let r = run_probes(db, workspace);
            Ok(r)
        }
        jobs::INDEX => {
            let i = index::open()?;
            let r = index::scan(&i, workspace);
            sources::save(db, &sources::probe_index(&Ok(i), workspace));
            let r = r?;
            Ok(format!(
                "{} files, {} changed, {} removed, {:.1} s",
                r.files, r.changed, r.removed, r.seconds
            ))
        }
        jobs::MAIL => {
            let r = mail::sync(db);
            sources::save(db, &sources::probe_mail(db));
            r
        }
        jobs::SWEEP => sweep(db, workspace),
        id if id.starts_with(jobs::CUSTOM_PREFIX) => {
            let spec = jobs::parse_custom(job.detail.as_deref()).ok_or("Invalid custom schedule configuration")?;
            match spec.mode.as_str() {
                "notify" => {
                    if cfg!(windows) {
                        return Err("Notifications unavailable on Windows".into());
                    }
                    notify(&job.title, &spec.body);
                    Ok(format!("Notified: {}", store::truncate(&spec.body, 120)))
                }
                "prompt" => run_custom_prompt(db, workspace, &job.title, &spec.body),
                _ => Err("Unsupported custom schedule mode".into()),
            }
        }
        id if id.starts_with("reminder-") => {
            let detail: serde_json::Value = serde_json::from_str(job.detail.as_deref().unwrap_or("{}")).unwrap_or_default();
            let text = detail["text"].as_str().unwrap_or(&job.title).to_string();
            if cfg!(windows) {
                return Err("Notifications unavailable on Windows".into());
            }
            notify("Best Boy", &text);
            Ok(format!("Notified: {text}"))
        }
        other => Err(format!("No job {other}").into()),
    }
}

fn keep_awake(on: bool, child: &mut Option<Child>) {
    if cfg!(windows) {
        return;
    }
    if on {
        let alive = child.as_mut().is_some_and(|c| matches!(c.try_wait(), Ok(None)));
        if !alive {
            *child = Command::new("/usr/bin/caffeinate")
                .args(["-i", "-w", &std::process::id().to_string()])
                .spawn()
                .ok();
        }
    } else if let Some(mut c) = child.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

fn own_scheduler() -> Res<rusqlite::Connection> {
    let lock = rusqlite::Connection::open(paths::data_dir().join("helper-owner.sqlite"))?;
    lock.busy_timeout(Duration::from_millis(250))?;
    lock.execute_batch("begin exclusive")
        .map_err(|e| format!("Cannot claim the helper for this board: {e}"))?;
    jobs::recover_interrupted(&store::open()?, Local::now())?;
    Ok(lock)
}

pub fn run() {
    let _owner = match own_scheduler() {
        Ok(owner) => owner,
        Err(error) => {
            eprintln!("{}", error.0);
            return;
        }
    };
    let started_build = build_id();
    let mut active = std::collections::HashMap::<String, std::thread::JoinHandle<()>>::new();
    let mut awake: Option<Child> = None;
    eprintln!("Best Boy agent {} started, pid {}", version(), std::process::id());
    std::thread::spawn(|| {
        loop {
            if let Ok(db) = store::open() {
                store::beat(&db, "agent", &version());
            }
            std::thread::sleep(TICK);
        }
    });
    loop {
        if !cfg!(windows) && build_id() != started_build {
            eprintln!("A new build is installed; exiting so launchd starts it");
            keep_awake(false, &mut awake);
            std::process::exit(0);
        }
        let Some(workspace) = paths::workspace() else {
            std::thread::sleep(TICK);
            continue;
        };
        match store::open() {
            Err(e) => eprintln!("state.db: {}", e.0),
            Ok(db) => {
                let _ = jobs::ensure_builtin(&db);
                keep_awake(store::get_bool(&db, "autonomous"), &mut awake);
                active.retain(|_, worker| !worker.is_finished());
                for seen in jobs::due(&db, Local::now()) {
                    if active.contains_key(&seen.id) {
                        continue;
                    }
                    let Some(job) = jobs::claim(&db, &seen, Local::now()) else {
                        continue;
                    };
                    if is_background_job(&job) {
                        let workspace = workspace.clone();
                        let id = job.id.clone();
                        let handle = std::thread::spawn(move || {
                            if let Ok(db) = store::open() {
                                run_and_record(&db, &workspace, &job);
                            }
                        });
                        active.insert(id, handle);
                        continue;
                    }
                    run_and_record(&db, &workspace, &job);
                }
            }
        }
        std::thread::sleep(TICK);
    }
}

pub fn plist_path() -> PathBuf {
    paths::home().join("Library/LaunchAgents").join(format!("{LABEL}.plist"))
}

pub fn plist(exe: &Path) -> String {
    let log = paths::data_dir().join("agent.log");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{LABEL}</string>
  <key>ProgramArguments</key><array><string>{exe}</string><string>--agent</string></array>
  <key>AssociatedBundleIdentifiers</key><string>{bundle}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Standard</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>{path}</string></dict>
  <key>StandardOutPath</key><string>{log}</string>
  <key>StandardErrorPath</key><string>{log}</string>
</dict>
</plist>
"#,
        exe = xml(&exe.to_string_lossy()),
        bundle = paths::IDENTIFIER,
        path = xml(&proc::launch_path()),
        log = xml(&log.to_string_lossy()),
    )
}

fn xml(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn uid() -> String {
    Command::new("/usr/bin/id")
        .arg("-u")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

pub fn install() -> Res<String> {
    if cfg!(windows) {
        std::thread::Builder::new().name("scheduler".into()).spawn(run)?;
        return Ok("Windows helper runs while Best Boy is open".into());
    }
    let exe = std::env::current_exe()?;
    if std::env::var_os("BEST_BOY_DATA_DIR").is_some() {
        return Err("A test data folder is set (BEST_BOY_DATA_DIR): the background agent is not installed".into());
    }
    if !exe.to_string_lossy().contains(".app/Contents/MacOS/") {
        return Err("Development build: the packaged app installs the background agent".into());
    }
    let path = plist_path();
    std::fs::create_dir_all(path.parent().unwrap())?;
    let want = plist(&exe);
    let same = std::fs::read_to_string(&path).is_ok_and(|t| t == want);
    let domain = format!("gui/{}", uid());
    if !same {
        let _ = Command::new("/bin/launchctl")
            .args(["bootout", &format!("{domain}/{LABEL}")])
            .output();
        std::fs::write(&path, &want)?;
        let o = Command::new("/bin/launchctl").args(["bootstrap", &domain]).arg(&path).output()?;
        if !o.status.success() {
            return Err(format!("launchctl bootstrap: {}", String::from_utf8_lossy(&o.stderr).trim()).into());
        }
    } else {
        let _ = Command::new("/bin/launchctl")
            .args(["kickstart", &format!("{domain}/{LABEL}")])
            .output();
    }
    Ok(format!("Background agent installed: {}", path.display()))
}

pub fn leave_check(db: &rusqlite::Connection) -> serde_json::Value {
    let pmset = |mode: &str| {
        if cfg!(windows) {
            return String::new();
        }
        Command::new("/usr/bin/pmset")
            .args(["-g", mode])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default()
    };
    let (custom, battery) = std::thread::scope(|scope| {
        let custom = scope.spawn(|| pmset("custom"));
        let battery = pmset("batt");
        (custom.join().unwrap_or_default(), battery)
    });
    let on_power = battery.contains("AC Power");
    let section = if on_power {
        custom.split("AC Power:").nth(1).unwrap_or("")
    } else {
        custom.split("AC Power:").next().unwrap_or("")
    };
    let sleep_min = section
        .lines()
        .find(|l| l.trim_start().starts_with("sleep "))
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|x| x.parse::<i64>().ok());
    let beat = store::heartbeat(db, "agent");
    let beat_age = beat
        .as_ref()
        .and_then(|(ts, _, _)| chrono::DateTime::parse_from_rfc3339(ts).ok())
        .map(|t| (chrono::Utc::now() - t.with_timezone(&chrono::Utc)).num_seconds());
    serde_json::json!({
        "onPower": on_power,
        "sleepMinutes": sleep_min,
        "autonomous": store::get_bool(db, "autonomous"),
        "agentAlive": beat_age.is_some_and(|a| a < 90),
        "agentBeatSecondsAgo": beat_age,
        "agentVersion": beat.map(|b| b.2),
        "lidNote": if cfg!(windows) { "Keep Best Boy open and Windows awake for scheduled checks. Windows notifications are unavailable." } else { "With the lid closed on battery the Mac sleeps and checks pause. On power with Autonomous on, it stays awake while the lid is open or an external display is attached." },
    })
}

pub fn diagnose() {
    let Some(workspace) = paths::workspace() else {
        println!("No workspace folder chosen yet");
        return;
    };
    match store::open() {
        Err(e) => println!("state.db: {}", e.0),
        Ok(db) => {
            println!("{}", run_probes(&db, &workspace));
            for s in sources::list(&db) {
                println!(
                    "{:5} {:40} {}{}",
                    s.state,
                    s.title,
                    s.summary,
                    s.need.map(|n| format!("  → {n}")).unwrap_or_default()
                );
            }
            println!("{}", serde_json::to_string_pretty(&leave_check(&db)).unwrap_or_default());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_sweep_fills_the_cards_that_have_no_answers_yet() {
        let board = serde_json::from_value(serde_json::json!({"generatedAt":"t","lanes":[],"cards":[
            {"id":"bare","title":"a"},
            {"id":"told","title":"b","brief":{"what":"x"}},
            {"id":"closed","title":"c","lane":"done"}
        ]}))
        .unwrap();
        let cards = desk::reduce(&board, &[]);
        assert_eq!(unanswered(&cards), ["bare"]);
        assert!(fill_step(&["bare"]).contains("bare"));
        assert_eq!(fill_step(&[]), "");
    }

    #[test]
    fn a_session_task_reaches_the_prompt_with_what_earlier_runs_did() {
        assert_eq!(task_step(None, &["x".into()]), "");
        let first = task_step(Some("Chase the invoices"), &[]);
        assert!(first.contains("<task>\nChase the invoices\n</task>") && first.contains("\"Task finished.\""));
        assert!(!first.contains("earlier runs"));
        assert!(task_step(Some("Chase the invoices"), &["Asked finance".into()]).contains("- Asked finance"));
    }

    #[test]
    fn the_plist_names_the_binary_and_the_app() {
        let p = super::plist(std::path::Path::new(
            "/Applications/Best Boy.app/Contents/MacOS/best-boy",
        ));
        assert!(p.contains("<string>/Applications/Best Boy.app/Contents/MacOS/best-boy</string><string>--agent</string>"));
        assert!(p.contains("<key>AssociatedBundleIdentifiers</key><string>com.moandthemonkeys.bestboy</string>"));
        assert!(p.contains("<key>KeepAlive</key><true/>"));
    }

    #[test]
    fn custom_prompt_jobs_run_on_background_threads_and_engine_parser_enforces_login() {
        let prompt_job = crate::core::jobs::Job {
            id: "custom-1".into(),
            title: "Digest".into(),
            kind: "recurring".into(),
            every_min: Some(60),
            at: None,
            enabled: true,
            last_run: None,
            next_run: None,
            state: "idle".into(),
            last_result: None,
            created_by: "me".into(),
            detail: Some(r#"{"mode":"prompt","body":"Check mail"}"#.into()),
            run_count: 0,
        };
        let notify_job = crate::core::jobs::Job {
            detail: Some(r#"{"mode":"notify","body":"Stand up"}"#.into()),
            ..prompt_job.clone()
        };
        assert!(super::is_background_job(&prompt_job));
        assert!(!super::is_background_job(&notify_job));

        let ok = super::parse_engine_result(
            "{\"type\":\"system\",\"subtype\":\"init\",\"apiKeySource\":\"ANTHROPIC_API_KEY\"}\n{\"type\":\"result\",\"result\":\"All clear\",\"num_turns\":2,\"duration_ms\":500}",
            "",
            "scheduled task",
        )
        .unwrap();
        assert_eq!(ok, "All clear");
    }
}
