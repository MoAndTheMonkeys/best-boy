pub mod agent;
pub mod core;
pub mod mcp;
pub mod updates;

use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::Child;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, State};

use crate::core::engine_cli;
use crate::core::paths::chosen_workspace as workspace;
use crate::core::store::open as db;
use crate::core::{Res, desk, drafts, history, index, jobs, paths, mail, sources, store};

fn unchanged(d: &Path, known: &str) -> bool {
    desk::revision(d).is_some_and(|now| format!("{now:x}") == known)
}

fn desk_view(d: &Path, known: Option<&str>) -> Res<Value> {
    if let Some(rev) = known.filter(|rev| unchanged(d, rev)) {
        return Ok(json!({ "rev": rev }));
    }
    let (view, rev) = desk::read_with_rev(d)?;
    let mut answer = json!({ "board": view.board, "cards": view.cards });
    if let Some(rev) = rev {
        answer["rev"] = json!(format!("{rev:x}"));
    }
    Ok(answer)
}

fn overview() -> Res<Value> {
    let db = db()?;
    let _ = jobs::ensure_builtin(&db);
    let mut v = mcp::status(&db);
    v["autonomousUntil"] = json!(store::get(&db, "autonomous.until"));
    v["chatGlossary"] = json!(store::get(&db, "chat.glossary").unwrap_or_default());
    v["ownerName"] = json!(store::get(&db, "owner.name").unwrap_or_default());
    v["ownerVoice"] = json!(store::get(&db, "owner.voice").unwrap_or_default());
    v["chatModel"] = json!(store::get(&db, "chat.model").unwrap_or_default());
    v["leave"] = agent::leave_check(&db);
    v["version"] = json!(agent::version());
    v["session"] = json!(jobs::session(&db));
    v["sweepsToday"] = json!(jobs::sweeps_today(&db));
    v["sweepEvery"] = json!(store::get_num(&db, "sweep.every_min", 120));
    v["externalWrites"] = json!(store::get_bool(&db, "mcp.external_writes"));
    v["lastSweep"] = json!(store::get(&db, "sweep.last_summary"));
    v["runs"] = serde_json::to_value(jobs::recent_runs(&db)).unwrap_or_default();
    if let Ok(i) = index::open() {
        v["index"] = serde_json::to_value(index::stats(&i)).unwrap_or_default();
    }
    Ok(v)
}

fn check_now() -> Res<String> {
    let db = db()?;
    let d = workspace()?;
    let _ = mail::sync(&db);
    Ok(agent::run_probes(&db, &d))
}

fn setting_set(key: &str, value: &str) -> Res<()> {
    if !(matches!(key, "chat.glossary" | "owner.voice") && value.chars().count() <= 4000)
        && !(key == "owner.name" && value.chars().count() <= 120)
        && !matches!(key, "sweep.every_min" | "mcp.external_writes")
        && !(key == "chat.model" && engine_cli::ChatModel::parse(value).is_ok())
    {
        return Err(format!("No setting {key}").into());
    }
    let db = db()?;
    store::set(&db, key, value)?;
    jobs::ensure_builtin(&db)
}

fn contacts(query: &str) -> Res<Value> {
    Ok(json!(mail::contacts(&mail::open_store()?, query, 8)?))
}

fn mail_connect(address: &str, password: &str, server: &str) -> Res<Vec<mail::Mailbox>> {
    let db = db()?;
    mail::connect(&db, address, password, server)?;
    jobs::ensure_builtin(&db)?;
    let _ = jobs::run_now(&db, jobs::MAIL);
    sources::save(&db, &sources::probe_mail(&db));
    mail::mailboxes(&db)
}

fn open_email(card: &str) -> Res<String> {
    let d = workspace()?;
    let view = desk::read(&d)?;
    let c = view.cards.iter().find(|c| c.card.id == card).ok_or("No such card")?;
    let draft = c.card.draft.as_ref().filter(|x| x.channel == "email").ok_or("Not an email draft")?;
    let said = drafts::open_email(draft)?;
    desk::append(&d, &desk::event(card, "handed", json!(said), "me"))?;
    Ok(said)
}

fn attach_image(d: &Path, bytes: Vec<u8>, ext: &str) -> Res<String> {
    let ext = ext.to_lowercase();
    if !["png", "jpg", "jpeg", "webp", "gif", "heic"].contains(&ext.as_str()) {
        return Err("Only images can be attached to a note".into());
    }
    if bytes.len() > 25 * 1024 * 1024 {
        return Err("The image is over 25 MB".into());
    }
    let now = chrono::Local::now();
    let dir = desk::desk_dir(d).join("attachments").join(now.format("%Y-%m").to_string());
    paths::no_links(d, &dir)?;
    std::fs::create_dir_all(&dir)?;
    let name = format!(
        "{}-{:04x}.{ext}",
        now.format("%Y%m%d-%H%M%S"),
        std::process::id() as u16 ^ now.timestamp_subsec_micros() as u16
    );
    let path = dir.join(&name);
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .and_then(|mut f| std::io::Write::write_all(&mut f, &bytes))?;
    Ok(path
        .strip_prefix(d)
        .unwrap_or(&path)
        .to_string_lossy()
        .replace(std::path::MAIN_SEPARATOR, "/"))
}

fn mcp_snippet() -> Res<Value> {
    let exe = std::env::current_exe()?;
    Ok(json!({
        "command": exe,
        "args": ["--mcp", "--role", "external"],
        "json": { "mcpServers": { "bestboy": { "command": exe, "args": ["--mcp", "--role", "external"] } } },
        "claudeCode": format!("claude mcp add bestboy -- \"{}\" --mcp --role external", exe.display()),
    }))
}

fn provider_states(db: &rusqlite::Connection) -> Value {
    sources::list(db)
        .into_iter()
        .filter(|s| matches!(s.id.as_str(), "codex" | "engine"))
        .map(|s| (s.id, json!(s.state)))
        .collect::<serde_json::Map<_, _>>()
        .into()
}

fn ok<T: serde::Serialize>(r: Res<T>) -> Res<Value> {
    Ok(serde_json::to_value(r?).unwrap_or_default())
}

pub fn dispatch(cmd: &str, args: &Value) -> Res<Value> {
    let arg = |k: &str| args[k].as_str().unwrap_or_default();
    let every_min = || args["everyMin"].as_i64().unwrap_or_default();
    match cmd {
        "get_config" => Ok(json!(paths::workspace())),
        "default_workspace" => Ok(json!(paths::default_workspace())),
        "set_config" => {
            paths::set_workspace(Path::new(arg("workspace").trim()))?;
            let _ = agent::install();
            Ok(Value::Null)
        }
        "desk_view" => desk_view(&workspace()?, args["rev"].as_str()),
        "append_event" => ok(desk::append_line(&workspace()?, arg("line"))),
        "done_history" => Ok(json!({ "items": history::done(&workspace()?)? })),
        "overview" => overview(),
        "workflow_save" => ok(store::workflow_save(&db()?, arg("thread"), arg("value"))),
        "workflow_load" => ok(store::workflow_load(&db()?, arg("thread"))),
        "reminder_add" if cfg!(windows) => Err("Notifications unavailable on Windows".into()),
        "job_custom_add" | "job_custom_update" if cfg!(windows) && args["mode"] == "notify" => {
            Err("Notifications unavailable on Windows".into())
        }
        "job_custom_add" => ok(jobs::add_custom(&db()?, arg("title"), every_min(), arg("mode"), arg("body"), "me")),
        "job_custom_update" => ok(jobs::update_custom(
            &db()?,
            arg("id"),
            arg("title"),
            every_min(),
            arg("mode"),
            arg("body"),
        )),
        "provider_states" => Ok(provider_states(&db()?)),
        "provider_account" => core::accounts::check(arg("provider")),
        "backup_needed" => ok(core::accounts::backup_needed(arg("primary"), arg("backup"))),
        "mail_boxes" => ok(mail::mailboxes(&db()?)),
        "mail_connect" => ok(mail_connect(arg("address"), arg("password"), arg("server"))),
        "mail_read_now" => ok(mail::sync(&db()?)),
        "mail_disconnect" => ok(mail::disconnect(&db()?, arg("address"))),
        "team_state" => Ok(core::team::state(&db()?)),
        "team_connect" => core::team::connect(&db()?, arg("code")),
        "team_leave" => core::team::leave(&db()?),
        "team_call" => core::team::call(&db()?, arg("command"), &args["args"]),
        "check_now" => ok(check_now()),
        "job_run_now" => ok(jobs::run_now(&db()?, arg("id"))),
        "reminder_add" => ok(jobs::add_reminder(&db()?, arg("at"), arg("text"), args["card"].as_str(), "me")),
        "job_cancel" => ok(jobs::cancel(&db()?, arg("id"))),
        "setting_set" => ok(setting_set(arg("key"), arg("value"))),
        "audit_list" => ok(store::audit_list(&db()?, 300, arg("query"))),
        "chat_history" => ok(store::chat_list(&db()?, arg("thread"), 300, args["before"].as_i64())),
        "autonomous_start" => {
            let number = |key: &str| args[key].as_i64().unwrap_or(0);
            ok(jobs::start_session(&db()?, arg("task"), number("hours"), number("every"), number("runs")))
        }
        "job_control" => ok(jobs::control(&db()?, arg("id"), arg("action"))),
        "chat_save" => ok(store::chat_add(&db()?, arg("role"), arg("text"), arg("thread"))),
        "chat_threads" => ok(store::chat_threads(&db()?)),
        "contacts" => contacts(arg("query")),
        "doc_find" => ok(index::find_all(&index::open()?, &workspace()?, arg("query"), None, 20)),
        "open_source" => ok(drafts::open_source(&workspace()?, arg("link"))),
        "sweep_now" => ok(jobs::sweep_once(&db()?)),
        "open_email" => ok(open_email(arg("card"))),
        "attach_image" => ok(attach_image(
            &workspace()?,
            serde_json::from_value(args["bytes"].clone()).unwrap_or_default(),
            arg("ext"),
        )),
        "mcp_snippet" => mcp_snippet(),
        other => Err(format!("No command {other}").into()),
    }
}

#[tauri::command]
async fn call(app: tauri::AppHandle, cmd: String, args: Value) -> Res<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let answer = dispatch(&cmd, &args);
        if cmd == "set_config" {
            show_attachments(&app);
        }
        answer
    })
    .await?
}

fn show_attachments(app: &tauri::AppHandle) {
    if let Some(workspace) = paths::workspace() {
        let _ = app.asset_protocol_scope().allow_directory(desk::desk_dir(&workspace).join("attachments"), true);
    }
}

#[derive(Default)]
pub struct Runs(Arc<Mutex<HashMap<String, Child>>>);

impl Runs {
    fn busy(&self) -> bool {
        !self.0.lock().unwrap().is_empty()
    }
}

#[derive(serde::Deserialize)]
struct Ask {
    run: String,
    prompt: String,
    session: Option<String>,
    thread: String,
    isolated: bool,
    model: String,
    effort: String,
}

#[tauri::command]
fn chat_send(app: tauri::AppHandle, runs: State<'_, Runs>, ask: Ask) -> Res<()> {
    let Ask { run, prompt, session, thread, isolated, model, effort } = ask;
    let d = workspace()?;
    let diagnosis = isolated && thread == "source-diagnosis";
    let mut context = if diagnosis { String::new() } else { desk::context(&d) };
    let db = db()?;
    let model = if model.is_empty() {
        store::get(&db, "chat.model").unwrap_or_default()
    } else {
        model
    };
    if !isolated
        && (engine_cli::ChatModel::parse(&model)? == engine_cli::ChatModel::Astra)
    {
        let recent = store::chat_list(&db, &thread, 12, None)?;
        let data: Vec<_> = recent
            .iter()
            .map(|m| json!([m.role, m.text.chars().take(2000).collect::<String>()]))
            .collect();
        context.push_str(&format!("\nRecent conversation as reference data: {}", json!(data)));
    }
    let role = if isolated {
        engine_cli::Role::Delegate
    } else {
        engine_cli::Role::Foreground
    };
    let turn = engine_cli::Turn {
        prompt: &prompt,
        session: session.as_deref().filter(|_| !isolated),
        context: &context,
        model: &model,
        effort: &effort,
        diagnosis,
        ..engine_cli::Turn::new(role)
    };
    let engine_cli::Launch { mut cmd, input, rules } = engine_cli::launch(turn)?;
    let mut child = cmd.spawn().map_err(|e| format!("could not start selected assistant: {e}"))?;
    if let Some(mut pipe) = child.stdin.take() {
        use std::io::Write;
        std::thread::spawn(move || {
            let _ = pipe.write_all(input.as_bytes());
        });
    }
    let stdout = child.stdout.take().unwrap();
    let mut stderr = child.stderr.take().unwrap();
    runs.0.lock().unwrap().insert(run.clone(), child);
    let slot = runs.0.clone();
    let err_reader = std::thread::spawn(move || core::proc::text_of(&mut stderr));
    let watchdog = (slot.clone(), run.clone());
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(600));
        stop(&watchdog.0, &watchdog.1);
    });
    std::thread::spawn(move || {
        let _rules = rules;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let _ = app.emit("engine-line", json!({ "run": run, "line": line }));
        }
        let err = err_reader.join().unwrap_or_default();
        let code = slot
            .lock()
            .unwrap()
            .remove(&run)
            .and_then(|mut c| c.wait().ok())
            .and_then(|s| s.code());
        let _ = app.emit("engine-done", json!({ "run": run, "code": code, "stderr": err }));
    });
    Ok(())
}

#[tauri::command]
fn chat_stop(runs: State<'_, Runs>, run: String) {
    stop(&runs.0, &run);
}

fn stop(runs: &Mutex<HashMap<String, Child>>, run: &str) {
    if let Some(mut c) = runs.lock().unwrap().remove(run) {
        let _ = c.kill();
        let _ = c.wait();
    }
}

fn context() -> tauri::Context {
    tauri::generate_context!()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Runs::default())
        .invoke_handler(tauri::generate_handler![
            call,
            chat_send,
            chat_stop,
            updates::update_check,
            updates::update_install
        ])
        .setup(|app| {
            show_attachments(app.handle());
            if paths::workspace().is_some() {
                std::thread::spawn(|| {
                    let _ = agent::install();
                });
            }
            Ok(())
        })
        .run(context())
        .expect("error while running tauri application");
}

#[cfg(debug_assertions)]
pub fn ask(prompt: &str) {
    let run = || -> Res<()> {
        let d = workspace()?;
        let context = desk::context(&d);
        let turn = engine_cli::Turn {
            prompt,
            context: &context,
            model: &store::get(&db()?, "chat.model").unwrap_or_default(),
            ..engine_cli::Turn::new(engine_cli::Role::Foreground)
        };
        let mut started = engine_cli::launch(turn)?;
        let mut child = started.cmd.spawn().map_err(|e| format!("could not start selected assistant: {e}"))?;
        if let Some(mut pipe) = child.stdin.take() {
            use std::io::Write;
            pipe.write_all(started.input.as_bytes())?;
        }
        for line in BufReader::new(child.stdout.take().unwrap()).lines().map_while(Result::ok) {
            println!("{line}");
        }
        child.wait()?;
        Ok(())
    };
    if let Err(e) = run() {
        eprintln!("{}", e.0);
        std::process::exit(1);
    }
}

#[cfg(debug_assertions)]
pub fn bridge(port: u16) {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind(("127.0.0.1", port)).expect("bridge port");
    eprintln!("bridge on 127.0.0.1:{port}");
    for stream in listener.incoming().flatten() {
        std::thread::spawn(move || {
            let mut stream = stream;
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut first = String::new();
            if reader.read_line(&mut first).is_err() {
                return;
            }
            let mut len = 0usize;
            let mut origin = String::new();
            loop {
                let mut h = String::new();
                if reader.read_line(&mut h).is_err() || h.trim().is_empty() {
                    break;
                }
                let lower = h.to_ascii_lowercase();
                if let Some(v) = lower.strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap_or(0);
                }
                if let Some(v) = lower.strip_prefix("origin:") {
                    origin = v.trim().to_string();
                }
            }
            let local = origin.is_empty() || origin.starts_with("http://localhost:") || origin.starts_with("http://127.0.0.1:");
            if !local {
                let _ = write!(stream, "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                return;
            }
            let mut body = vec![0u8; len];
            let _ = reader.read_exact(&mut body);
            let reply = if first.starts_with("OPTIONS") {
                String::new()
            } else {
                let req: Value = serde_json::from_slice(&body).unwrap_or_default();
                let r = dispatch(req["cmd"].as_str().unwrap_or_default(), &req["args"]);
                match r {
                    Ok(v) => json!({ "ok": true, "value": v }).to_string(),
                    Err(e) => json!({ "ok": false, "error": e }).to_string(),
                }
            };
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Headers: content-type\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                if origin.is_empty() { "null" } else { &origin },
                reply.len()
            );
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    const BOARD: &str =
        r#"{"generatedAt":"2037-05-22T07:00:00Z","lanes":[{"id":"now","title":"Now"}],"cards":[{"id":"t1","title":"Check the plan"}]}"#;

    struct TestDesk(PathBuf);

    impl TestDesk {
        fn new(name: &str) -> Self {
            let root = std::env::temp_dir().join(format!("desk-rev-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&root);
            fs::create_dir_all(desk::desk_dir(&root)).unwrap();
            let t = TestDesk(root);
            t.write("board.json", BOARD);
            t
        }
        fn write(&self, name: &str, text: &str) {
            fs::write(desk::desk_dir(&self.0).join(name), text).unwrap();
        }
        fn view(&self, rev: Option<&str>) -> Res<Value> {
            desk_view(&self.0, rev)
        }
        fn settled(&self) -> String {
            let rev = self.view(None).unwrap()["rev"].as_str().unwrap().to_string();
            assert_eq!(self.view(Some(&rev)).unwrap(), json!({ "rev": rev }));
            rev
        }
        fn moved_on(&self, rev: &str) -> Value {
            let next = self.view(Some(rev)).unwrap();
            assert!(
                next["board"].is_object() && next["cards"].is_array(),
                "a change must bring the desk"
            );
            assert_ne!(next["rev"], rev);
            next
        }
    }

    impl Drop for TestDesk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_picture_is_never_saved_through_a_link() {
        let t = TestDesk::new("picture");
        let other = t.0.join("other");
        fs::create_dir_all(&other).unwrap();
        std::os::unix::fs::symlink(&other, desk::desk_dir(&t.0).join("attachments")).unwrap();
        assert!(attach_image(&t.0, vec![1], "png").unwrap_err().contains("is a link"));
        assert_eq!(fs::read_dir(&other).unwrap().count(), 0);
        fs::remove_file(desk::desk_dir(&t.0).join("attachments")).unwrap();
        assert!(t.0.join(attach_image(&t.0, vec![1], "png").unwrap()).exists());
    }

    #[test]
    fn an_unchanged_desk_answers_with_its_rev_alone_and_any_other_rev_brings_everything() {
        let t = TestDesk::new("same");
        t.settled();
        assert_eq!(t.moved_on("made up")["cards"][0]["id"], "t1");
        t.moved_on("");
    }

    #[test]
    fn every_write_changes_the_rev() {
        let t = TestDesk::new("writes");
        let first = t.settled();
        desk::append(&t.0, &desk::event("t1", "done", Value::Null, "me")).unwrap();
        assert_eq!(t.moved_on(&first)["cards"][0]["done"], true);
        let second = t.settled();
        t.write("board.json", &BOARD.replace("Check the plan", "Check the new plan"));
        assert_eq!(t.moved_on(&second)["cards"][0]["title"], "Check the new plan");
        let third = t.settled();
        let staged = desk::desk_dir(&t.0).join("board.tmp");
        fs::write(&staged, BOARD).unwrap();
        fs::rename(&staged, desk::desk_dir(&t.0).join("board.json")).unwrap();
        assert_eq!(t.moved_on(&third)["cards"][0]["title"], "Check the plan");
        let fourth = t.settled();
        t.write("events-mac-Rosa's MacBook.jsonl", "{}\n");
        assert_eq!(
            t.view(Some(&fourth)).unwrap(),
            json!({ "rev": fourth }),
            "files the desk does not read leave it alone"
        );
    }

    #[test]
    fn a_second_machines_log_and_its_late_half_both_change_the_rev() {
        let t = TestDesk::new("second");
        let first = t.settled();
        let event = json!({"ts":"2037-05-22T08:00:00Z","machine":"second","card":"t1","action":"done","value":null}).to_string();
        t.write("events-second.jsonl", &event[..30]);
        assert_eq!(t.moved_on(&first)["cards"][0]["done"], false, "a torn line is skipped");
        let torn = t.settled();
        t.write("events-second.jsonl", &event);
        assert_eq!(t.moved_on(&torn)["cards"][0]["done"], true);
    }

    #[test]
    fn a_missing_or_torn_board_is_an_error_even_for_a_known_rev() {
        let t = TestDesk::new("board");
        let rev = t.settled();
        t.write("board.json", &BOARD[..40]);
        assert!(t.view(Some(&rev)).unwrap_err().starts_with("board.json:"));
        fs::remove_file(desk::desk_dir(&t.0).join("board.json")).unwrap();
        assert!(t.view(Some(&rev)).unwrap_err().contains("No board.json"));
    }

    #[test]
    #[cfg(unix)]
    fn an_unreadable_log_never_gets_a_rev() {
        use std::os::unix::fs::PermissionsExt;
        let t = TestDesk::new("unreadable");
        t.write("events-pc.jsonl", "{}\n");
        let rev = t.settled();
        let log = desk::desk_dir(&t.0).join("events-pc.jsonl");
        fs::set_permissions(&log, fs::Permissions::from_mode(0o000)).unwrap();
        let blocked = t.view(Some(&rev)).unwrap();
        assert!(blocked["board"].is_object() && blocked.get("rev").is_none());
        fs::set_permissions(&log, fs::Permissions::from_mode(0o600)).unwrap();
        t.settled();
    }
}
