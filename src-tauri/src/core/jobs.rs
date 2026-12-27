use chrono::{DateTime, Duration, Local};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use super::{Res, store};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomSpec {
    pub mode: String,
    pub body: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub every_min: Option<i64>,
    pub at: Option<String>,
    pub enabled: bool,
    pub last_run: Option<String>,
    pub next_run: Option<String>,
    pub state: String,
    pub last_result: Option<String>,
    pub created_by: String,
    pub detail: Option<String>,
    pub run_count: i64,
}

pub const PROBES: &str = "probes";
pub const INDEX: &str = "index";
pub const MAIL: &str = "mail";
pub const SWEEP: &str = "sweep";
const SWEEP_ONCE: &str = "sweep.once";
const SWEEP_RESUME: &str = "sweep.resume";
const CHECK_NOW: &str = "Check now: ";
pub const CUSTOM_PREFIX: &str = "custom-";

const MIN_CUSTOM_EVERY_MIN: i64 = 5;
const MAX_CUSTOM_EVERY_MIN: i64 = 43200;

pub fn parse_custom(detail: Option<&str>) -> Option<CustomSpec> {
    let spec: CustomSpec = serde_json::from_str(detail?).ok()?;
    (matches!(spec.mode.as_str(), "prompt" | "notify") && !spec.body.trim().is_empty()).then_some(spec)
}

fn claim_limit(id: &str) -> i64 {
    match id {
        SWEEP => 20,
        INDEX => 90,
        MAIL => 30,
        other if other.starts_with(CUSTOM_PREFIX) => 20,
        _ => 10,
    }
}

fn next_after_change(job: &Job, every_min: i64) -> Option<String> {
    if job.every_min == Some(every_min) || job.state == "running" {
        return job.next_run.clone();
    }
    let now = Local::now();
    let target = job.last_run.as_deref().and_then(parse).unwrap_or(now) + Duration::minutes(every_min);
    Some(fmt(target.max(now)))
}

fn parse(t: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(t).ok().map(|x| x.with_timezone(&Local))
}

fn fmt(t: DateTime<Local>) -> String {
    t.to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

pub fn ensure_builtin(db: &Connection) -> Res<()> {
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)?;
    if store::get(db, "autonomous.until").is_some_and(|end| parse(&end).is_none_or(|end| end <= Local::now())) {
        stop_sweep(db)?;
    }
    let sweep_every = store::get_num(db, "sweep.every_min", 120).clamp(15, 240);
    let autonomous = store::get_bool(db, "autonomous") || store::get_bool(db, SWEEP_ONCE);
    let builtin = [
        (
            PROBES,
            "Check every source",
            Some(5),
            true,
            "Your mailboxes, your AI account, the board and the document index",
        ),
        (
            INDEX,
            "Update the document index",
            Some(15),
            true,
            "File names in the workspace, the text of your notes, and the links between them",
        ),
        (MAIL, "Read new mail", Some(10), true, "Copies new messages from your mailboxes to this computer"),
        (
            SWEEP,
            "Assistant sweep (AI)",
            Some(sweep_every),
            autonomous,
            "Reads new mail since its last run and proposes cards.",
        ),
    ];
    for (id, title, every, enabled, detail) in builtin {
        let kind = "recurring";
        db.execute(
            "insert into jobs(id, title, kind, every_min, enabled, created_by, detail, next_run) values(?1, ?2, ?3, ?4, ?5, 'app', ?6, ?7)
             on conflict(id) do update set title = ?2, kind = ?3, detail = ?6 where (title, kind, detail) is not (?2, ?3, ?6)",
            params![id, title, kind, every, enabled, detail, fmt(Local::now())],
        )?;
    }
    let next_run = next_after_change(&one(db, SWEEP)?, sweep_every);
    db.execute(
        "update jobs set enabled = ?1, every_min = ?2, next_run = ?3 where id = ?4 and (enabled, every_min, next_run) is not (?1, ?2, ?3)",
        params![autonomous, sweep_every, next_run, SWEEP],
    )?;
    Ok(tx.commit()?)
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub task: String,
    pub started: String,
    pub runs: i64,
    pub done: i64,
}

const SESSION: [&str; 4] = ["autonomous.task", "autonomous.started", "autonomous.runs", "autonomous.done"];
pub const TASK_FINISHED: &str = "Task finished";
const MAX_HOURS: i64 = 72;
const MAX_RUNS: i64 = 24;

pub fn session(db: &Connection) -> Session {
    let text = |key: &str| store::get(db, key).unwrap_or_default();
    Session {
        task: text(SESSION[0]),
        started: text(SESSION[1]),
        runs: store::get_num(db, SESSION[2], 0),
        done: store::get_num(db, SESSION[3], 0),
    }
}

pub fn session_task(db: &Connection) -> Option<String> {
    let working = store::get_bool(db, "autonomous") && !store::get_bool(db, SWEEP_ONCE);
    working.then(|| session(db).task).filter(|task| !task.is_empty())
}

pub fn start_session(db: &Connection, task: &str, hours: i64, every_min: i64, runs: i64) -> Res<()> {
    if !(1..=MAX_HOURS).contains(&hours) {
        return Err("A session lasts from 1 hour to 3 days".into());
    }
    if !(15..=240).contains(&every_min) {
        return Err("Runs are 15 minutes to 4 hours apart".into());
    }
    if !(1..=MAX_RUNS).contains(&runs) {
        return Err("A session has 1 to 24 runs".into());
    }
    let now = Local::now();
    let started = now.to_rfc3339_opts(chrono::SecondsFormat::Millis, false);
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)?;
    let values = [store::truncate(task.trim(), 2000), started, runs.to_string(), "0".to_string()];
    for (key, value) in SESSION.iter().zip(&values) {
        store::set(&tx, key, value)?;
    }
    store::set(&tx, SWEEP_ONCE, "false")?;
    store::set(&tx, SWEEP_RESUME, "")?;
    store::set(&tx, "autonomous", "true")?;
    store::set(&tx, "autonomous.until", &fmt(now + Duration::hours(hours)))?;
    store::set(&tx, "sweep.every_min", &every_min.to_string())?;
    let n = tx.execute(
        "update jobs set enabled = 1, every_min = ?2, next_run = case state when 'running' then next_run else ?3 end where id = ?1",
        params![SWEEP, every_min, fmt(now)],
    )?;
    if n != 1 {
        return Err("The background helper has not set up its jobs yet. Try again in a minute.".into());
    }
    Ok(tx.commit()?)
}

fn in_session(session: &Session, job: &Job) -> bool {
    let began = |t: &str| DateTime::parse_from_rfc3339(t).ok();
    began(&session.started)
        .zip(job.last_run.as_deref().and_then(began))
        .is_some_and(|(start, run)| run >= start)
}

fn next_sweep(db: &Connection, job: &Job, once: bool, now: DateTime<Local>) -> Res<String> {
    let every = Duration::minutes(one(db, SWEEP)?.every_min.unwrap_or(120));
    let session = session(db);
    let waiting = store::get_bool(db, "autonomous") && !session.started.is_empty();
    if once && waiting {
        return Ok(store::get(db, SWEEP_RESUME).filter(|at| !at.is_empty()).unwrap_or_else(|| fmt(now)));
    }
    Ok(fmt(if waiting && !in_session(&session, job) { now } else { now + every }))
}

fn count_run(db: &Connection, job: &Job, ok: bool, summary: &str) -> Res<()> {
    let session = session(db);
    if !ok || !store::get_bool(db, "autonomous") || !in_session(&session, job) || summary.starts_with(NO_AI) {
        return Ok(());
    }
    let done = session.done + 1;
    store::set(db, SESSION[3], &done.to_string())?;
    let finished = !session.task.is_empty() && summary.trim_start_matches(|c: char| !c.is_alphabetic()).starts_with(TASK_FINISHED);
    if finished || (session.runs > 0 && done >= session.runs) {
        stop_sweep(db)?;
    }
    Ok(())
}

pub fn session_reports(db: &Connection) -> Vec<String> {
    let start = session(db).started;
    let mut reports: Vec<String> = store::readable_rows(
        db,
        "select summary from runs where job_id = ?1 and julianday(started) >= julianday(?2) and summary not like ?3 and summary not like ?4 and ok = 1 order by id desc limit 3",
        params![SWEEP, start, format!("{NO_AI}%"), format!("{CHECK_NOW}%")],
        |r| r.get::<_, Option<String>>(0),
    )
    .unwrap_or_default()
    .into_iter()
    .flatten()
    .collect();
    reports.reverse();
    reports
}

fn stop_sweep(db: &Connection) -> Res<()> {
    store::set(db, "autonomous", "false")?;
    store::set(db, SWEEP_ONCE, "false")?;
    db.execute("delete from settings where key = 'autonomous.until'", [])?;
    Ok(())
}

pub fn control(db: &Connection, id: &str, action: &str) -> Res<()> {
    let tx = db.unchecked_transaction()?;
    let n = if id == SWEEP {
        if action != "pause" {
            return Err("Start Autonomous with a task, a length and a number of runs".into());
        }
        stop_sweep(&tx)?;
        tx.execute("update jobs set enabled = 0 where id = ?1", [id])
    } else {
        let enabled = match action {
            "pause" => false,
            "resume" => true,
            _ => return Err("Unknown job action".into()),
        };
        tx.execute("update jobs set enabled = ?1 where id = ?2 and kind in ('recurring','once') and state != 'done' and (kind != 'once' or state = 'idle')", params![enabled, id])
    }?;
    if n != 1 {
        return Err("This job cannot be changed here".into());
    }
    Ok(tx.commit()?)
}

fn row(r: &rusqlite::Row) -> rusqlite::Result<Job> {
    Ok(Job {
        id: r.get(0)?,
        title: r.get(1)?,
        kind: r.get(2)?,
        every_min: r.get(3)?,
        at: r.get(4)?,
        enabled: r.get::<_, i64>(5)? == 1,
        last_run: r.get(6)?,
        next_run: r.get(7)?,
        state: r.get(8)?,
        last_result: r.get(9)?,
        created_by: r.get(10)?,
        detail: r.get(11)?,
        run_count: r.get(12)?,
    })
}

const COLS: &str = "id, title, kind, every_min, at, enabled, last_run, next_run, state, last_result, created_by, detail, (select count(*) from runs where job_id = jobs.id)";

fn one(db: &Connection, id: &str) -> rusqlite::Result<Job> {
    db.query_row(&format!("select {COLS} from jobs where id = ?1"), [id], row)
}

pub fn list(db: &Connection) -> Vec<Job> {
    let order = "case kind when 'recurring' then 0 when 'once' then 1 else 2 end, coalesce(at, ''), id";
    store::readable_rows(db, &format!("select {COLS} from jobs order by {order}"), [], row).unwrap_or_default()
}

pub fn add_reminder(db: &Connection, at: &str, text: &str, card: Option<&str>, by: &str) -> Res<Job> {
    let when = store::parse_minute(at)
        .ok_or_else(|| format!("{at}: use YYYY-MM-DD HH:MM, this computer's time"))?
        .and_local_timezone(Local)
        .single()
        .ok_or("ambiguous local time")?;
    if when < Local::now() - Duration::minutes(1) {
        return Err(format!("{at} has passed").into());
    }
    let id = super::desk::new_id("reminder");
    let detail = serde_json::json!({ "text": text, "card": card }).to_string();
    db.execute(
        "insert into jobs(id, title, kind, at, enabled, next_run, created_by, detail) values(?1, ?2, 'once', ?3, 1, ?3, ?4, ?5)",
        params![id, format!("Remind: {}", store::truncate(text, 60)), fmt(when), by, detail],
    )?;
    Ok(one(db, &id)?)
}

fn validate_custom(title: &str, every_min: i64, mode: &str, body: &str) -> Res<(String, CustomSpec)> {
    let clean_title = title.trim();
    if clean_title.is_empty() {
        return Err("Schedule title is required".into());
    }
    let clean_body = body.trim();
    if clean_body.is_empty() {
        return Err("Schedule instructions or reminder text are required".into());
    }
    if !(MIN_CUSTOM_EVERY_MIN..=MAX_CUSTOM_EVERY_MIN).contains(&every_min) {
        return Err("Frequency must be between 5 minutes and 30 days".into());
    }
    if !matches!(mode, "prompt" | "notify") {
        return Err("Schedule mode must be prompt or notify".into());
    }
    Ok((
        store::truncate(clean_title, 120),
        CustomSpec {
            mode: mode.to_string(),
            body: store::truncate(clean_body, 2000),
        },
    ))
}

pub fn add_custom(db: &Connection, title: &str, every_min: i64, mode: &str, body: &str, by: &str) -> Res<Job> {
    let (clean_title, spec) = validate_custom(title, every_min, mode, body)?;
    let id = super::desk::new_id("custom");
    let detail = serde_json::to_string(&spec)?;
    let next = fmt(Local::now() + Duration::minutes(every_min));
    db.execute(
        "insert into jobs(id, title, kind, every_min, enabled, next_run, created_by, detail) values(?1, ?2, 'recurring', ?3, 1, ?4, ?5, ?6)",
        params![id, clean_title, every_min, next, by, detail],
    )?;
    Ok(one(db, &id)?)
}

pub fn update_custom(db: &Connection, id: &str, title: &str, every_min: i64, mode: &str, body: &str) -> Res<Job> {
    let (clean_title, spec) = validate_custom(title, every_min, mode, body)?;
    let detail = serde_json::to_string(&spec)?;
    let tx = db.unchecked_transaction()?;
    let current = one(&tx, id)
        .optional()?
        .filter(|j| j.kind == "recurring" && j.created_by != "app")
        .ok_or("Only a custom recurring schedule can be edited")?;
    tx.execute(
        "update jobs set title = ?2, every_min = ?3, detail = ?4, next_run = ?5 where id = ?1",
        params![id, clean_title, every_min, detail, next_after_change(&current, every_min)],
    )?;
    tx.commit()?;
    Ok(one(db, id)?)
}

pub fn cancel(db: &Connection, id: &str) -> Res<()> {
    let n = db
        .execute(
            "delete from jobs where id = ?1 and (kind = 'once' or (kind = 'recurring' and created_by != 'app')) and state not in ('done','running')",
            [id],
        )?;
    if n == 0 {
        return Err("Only a reminder or custom schedule that is not running can be deleted".into());
    }
    Ok(())
}

pub fn recover_interrupted(db: &Connection, now: DateTime<Local>) -> Res<()> {
    let interrupted = store::rows(
        db,
        &format!("select {COLS} from jobs where state='running'"),
        [],
        row,
    )?;
    for job in interrupted {
        if matches!(job.id.as_str(), INDEX | PROBES | MAIL) {
            db.execute(
                "update jobs set state='idle', next_run=?1 where id=?2 and state='running' and last_run is ?3",
                params![fmt(now), job.id, job.last_run],
            )?;
        } else if !finish(
            db,
            &job,
            false,
            "Interrupted by a helper restart. Check the result before repeating this task.",
            now,
        ) {
            return Err(format!("Could not record interrupted job {}", job.id).into());
        }
    }
    Ok(())
}

pub fn due(db: &Connection, now: DateTime<Local>) -> Vec<Job> {
    let mut out: Vec<Job> = list(db)
        .into_iter()
        .filter(|j| j.enabled && j.state != "done")
        .filter(|j| j.next_run.as_deref().and_then(parse).is_none_or(|t| t <= now))
        .collect();
    out.sort_by_key(|j| match j.id.as_str() {
        MAIL => 0,
        INDEX => 3,
        SWEEP => 2,
        _ => 1,
    });
    out
}

pub fn claim(db: &Connection, job: &Job, now: DateTime<Local>) -> Option<Job> {
    let token = now.to_rfc3339_opts(chrono::SecondsFormat::Millis, false);
    let stale = fmt(now - Duration::minutes(claim_limit(&job.id)));
    let n = db
        .execute(
            "update jobs set state = 'running', last_run = ?2
             where id = ?1 and enabled = 1 and state != 'done'
               and coalesce(next_run, '') = coalesce(?4, '')
               and (id != 'sweep' or not exists(select 1 from settings where key='autonomous.until' and julianday(value) <= julianday(?2)))
               and (state != 'running' or last_run is null or julianday(last_run) < julianday(?3))",
            params![job.id, token, stale, job.next_run],
        )
        .unwrap_or(0);
    (n == 1).then(|| Job {
        state: "running".into(),
        last_run: Some(token),
        ..job.clone()
    })
}

pub fn finish(db: &Connection, job: &Job, ok: bool, summary: &str, now: DateTime<Local>) -> bool {
    let (state, next, enabled) = match job.kind.as_str() {
        "once" => (if ok { "done" } else { "failed" }, None, false),
        _ => (
            if ok { "idle" } else { "failed" },
            job.every_min.map(|m| fmt(now + Duration::minutes(m))),
            true,
        ),
    };
    let started = job.last_run.clone().unwrap_or_else(|| fmt(now));
    let write = || -> Res<bool> {
        let tx = db.unchecked_transaction()?;
        let n = tx.execute(
            "update jobs set state = ?2, last_result = ?3, next_run = ?4, enabled = enabled and ?5 where id = ?1 and state = 'running' and last_run = ?6",
            params![job.id, state, store::truncate(summary, 500), next, enabled as i64, started],
        )?;
        if n == 1 {
            let mut told = store::truncate(summary, 2000);
            if job.id == SWEEP {
                let once = store::get_bool(&tx, SWEEP_ONCE);
                let next = next_sweep(&tx, job, once, now)?;
                if once {
                    store::set(&tx, SWEEP_ONCE, "false")?;
                    store::set(&tx, SWEEP_RESUME, "")?;
                    told = format!("{CHECK_NOW}{told}");
                } else {
                    count_run(&tx, job, ok, summary)?;
                }
                tx.execute(
                    "update jobs set enabled = ?1, next_run = ?2 where id = ?3",
                    params![store::get_bool(&tx, "autonomous"), next, SWEEP],
                )?;
            }
            tx.execute(
                "insert into runs(job_id, started, ended, ok, summary) values(?1, ?2, ?3, ?4, ?5)",
                params![job.id, started, fmt(now), ok as i64, told],
            )?;
        }
        tx.commit()?;
        Ok(n == 1)
    };
    match write() {
        Ok(done) => done,
        Err(e) => {
            eprintln!("jobs: could not record the end of {}: {}", job.id, e.0);
            false
        }
    }
}

pub fn run_now(db: &Connection, id: &str) -> Res<()> {
    let n = db.execute(
        "update jobs set next_run = ?2 where id = ?1 and kind = 'recurring' and enabled = 1 and state != 'running'",
        params![id, fmt(Local::now() - Duration::seconds(1))],
    )?;
    if n != 1 {
        return Err("This job is already running or unavailable".into());
    }
    Ok(())
}

pub fn sweep_once(db: &Connection) -> Res<()> {
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)?;
    if one(&tx, SWEEP)?.state == "running" {
        return Err("A check is already running".into());
    }
    if !store::get_bool(&tx, SWEEP_ONCE) {
        store::set(&tx, SWEEP_RESUME, &one(&tx, SWEEP)?.next_run.unwrap_or_default())?;
    }
    store::set(&tx, SWEEP_ONCE, "true")?;
    tx.execute(
        "update jobs set enabled = 1, next_run = ?2 where id = ?1",
        params![SWEEP, fmt(Local::now() - Duration::seconds(1))],
    )?;
    Ok(tx.commit()?)
}

#[derive(Serialize)]
pub struct Run {
    pub job_id: String,
    pub started: String,
    pub ended: Option<String>,
    pub ok: Option<bool>,
    pub summary: Option<String>,
}

pub fn recent_runs(db: &Connection) -> Vec<Run> {
    store::readable_rows(
        db,
        "select job_id, started, ended, ok, summary from
           (select *, row_number() over (partition by job_id order by id desc) as nth from runs)
         where nth <= case job_id when ?1 then ?2 else 8 end order by id desc",
        params![SWEEP, MAX_RUNS],
        |r| {
            Ok(Run {
                job_id: r.get(0)?,
                started: r.get(1)?,
                ended: r.get(2)?,
                ok: r.get::<_, Option<i64>>(3)?.map(|x| x == 1),
                summary: r.get(4)?,
            })
        },
    )
    .unwrap_or_default()
}

pub const NO_AI: &str = "No AI run: ";
const AI_START: &str = "sweep-ai";

pub fn reserve_sweep(db: &Connection, cap: i64) -> Res<()> {
    let tx = rusqlite::Transaction::new_unchecked(db, rusqlite::TransactionBehavior::Immediate)?;
    if sweeps_today(&tx) >= cap {
        return Err("Daily AI limit reached".into());
    }
    db.execute(
        "insert into runs(job_id, started, summary) values(?1, ?2, 'AI sweep started')",
        params![AI_START, fmt(Local::now())],
    )?;
    Ok(tx.commit()?)
}

pub fn sweeps_today(db: &Connection) -> i64 {
    let since = fmt(Local::now() - Duration::hours(24));
    db.query_row(
        "select count(*) from runs where job_id = ?1 and julianday(started) >= julianday(?2)",
        params![AI_START, since],
        |r| r.get(0),
    )
    .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let path = std::env::temp_dir().join(format!("jobs-{}-{}.db", std::process::id(), rand_suffix()));
        store::open_at(&path).unwrap()
    }
    fn claim_due(db: &Connection, now: DateTime<Local>) -> Vec<Job> {
        due(db, now).iter().filter_map(|j| claim(db, j, now)).collect()
    }
    fn rand_suffix() -> u32 {
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
    }

    #[test]
    fn restart_releases_index_and_skips_ambiguous_actions_once() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let now = Local::now();
        let task = add_custom(&db, "Read updates", 60, "prompt", "Summarize updates", "me").unwrap();
        db.execute(
            "update jobs set state='running',last_run=?1 where id in (?2,?3)",
            params![fmt(now), INDEX, task.id],
        )
        .unwrap();
        recover_interrupted(&db, now).unwrap();
        recover_interrupted(&db, now).unwrap();
        let all = list(&db);
        let index = all.iter().find(|j| j.id == INDEX).unwrap();
        assert_eq!(index.state, "idle");
        assert!(claim(&db, index, now).is_some());
        let job = all.iter().find(|j| j.id == task.id).unwrap();
        assert_eq!((job.state.as_str(), job.run_count), ("failed", 1));
        assert!(parse(job.next_run.as_deref().unwrap()).unwrap() > now);
    }

    #[test]
    fn cap_compares_instants_across_timezone_changes() {
        let db = db();
        let offset = chrono::FixedOffset::west_opt(10 * 3600).unwrap();
        let last = (Local::now() - Duration::hours(23)).with_timezone(&offset).to_rfc3339();
        db.execute("insert into runs(job_id,started) values(?1,?2)", params![AI_START, last])
            .unwrap();
        assert_eq!(sweeps_today(&db), 1);
    }

    #[test]
    fn paused_jobs_stay_paused_even_if_they_finish_later() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let now = Local::now();
        let job = claim_due(&db, now).into_iter().find(|j| j.id == MAIL).unwrap();
        control(&db, MAIL, "pause").unwrap();
        assert!(finish(&db, &job, true, "done", now));
        ensure_builtin(&db).unwrap();
        let saved = list(&db).into_iter().find(|j| j.id == MAIL).unwrap();
        assert_eq!((saved.enabled, saved.run_count), (false, 1));
        control(&db, MAIL, "resume").unwrap();
        assert!(due(&db, now + Duration::days(7)).iter().any(|j| j.id == MAIL));
    }

    #[test]
    fn timed_sweep_expires_even_if_claimed_from_an_old_snapshot() {
        let db = db();
        ensure_builtin(&db).unwrap();
        assert!(control(&db, SWEEP, "resume").is_err());
        start_session(&db, "", 8, 120, 8).unwrap();
        let now = Local::now();
        let job = due(&db, now).into_iter().find(|j| j.id == SWEEP).unwrap();
        assert!(claim(&db, &job, now + Duration::hours(9)).is_none());
        store::set(&db, "autonomous.until", &fmt(now - Duration::seconds(1))).unwrap();
        ensure_builtin(&db).unwrap();
        assert!(!store::get_bool(&db, "autonomous"));
        assert!(claim(&db, &job, now).is_none());
    }

    #[test]
    fn check_now_sweeps_once_and_leaves_autonomous_as_it_was() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let sweep = |db: &Connection| list(db).into_iter().find(|j| j.id == SWEEP).unwrap();
        for autonomous in [false, true] {
            if autonomous {
                start_session(&db, "", 8, 120, 8).unwrap();
            }
            if autonomous {
                run_sweep(&db, "first run");
            }
            let planned = sweep(&db).next_run;
            let now = Local::now();
            sweep_once(&db).unwrap();
            ensure_builtin(&db).unwrap();
            let job = claim_due(&db, now).into_iter().find(|j| j.id == SWEEP).unwrap();
            assert!(sweep_once(&db).unwrap_err().contains("already running"));
            assert!(finish(&db, &job, true, "read", now));
            ensure_builtin(&db).unwrap();
            assert_eq!(sweep(&db).enabled, autonomous);
            assert_eq!(store::get_bool(&db, "autonomous"), autonomous);
            if autonomous {
                assert_eq!(sweep(&db).next_run, planned, "a check leaves the session's next run where it was");
            }
            assert!(due(&db, Local::now()).iter().all(|j| j.id != SWEEP));
        }
    }

    fn run_sweep(db: &Connection, summary: &str) -> DateTime<Local> {
        let now = Local::now() + Duration::seconds(1);
        db.execute("update jobs set next_run = ?1 where id = ?2", params![fmt(now), SWEEP])
            .unwrap();
        let job = claim_due(db, now).into_iter().find(|j| j.id == SWEEP).unwrap();
        assert!(finish(db, &job, true, summary, now));
        now
    }

    #[test]
    fn a_session_starts_at_once_and_stops_after_its_runs() {
        let db = db();
        ensure_builtin(&db).unwrap();
        assert!(start_session(&db, "x", 0, 60, 2).is_err());
        assert!(start_session(&db, "x", 8, 5, 2).is_err());
        assert!(start_session(&db, "x", 8, 60, 0).is_err());
        assert_eq!(session_task(&db), None);
        start_session(&db, "  Chase the invoices ", 8, 60, 2).unwrap();
        ensure_builtin(&db).unwrap();
        assert_eq!(session_task(&db).as_deref(), Some("Chase the invoices"));
        assert!(due(&db, Local::now()).iter().any(|j| j.id == SWEEP && j.every_min == Some(60)));
        run_sweep(&db, "Asked finance");
        run_sweep(&db, &format!("{NO_AI}nothing new"));
        assert_eq!(session(&db).done, 1);
        assert_eq!(session_reports(&db), ["Asked finance"]);
        assert!(store::get_bool(&db, "autonomous"));
        run_sweep(&db, "Finance answered");
        assert!(!store::get_bool(&db, "autonomous"));
        ensure_builtin(&db).unwrap();
        assert!(!list(&db).iter().find(|j| j.id == SWEEP).unwrap().enabled);
        assert_eq!((session(&db).done, session_task(&db)), (2, None));
    }

    #[test]
    fn a_session_ends_early_when_its_task_is_finished() {
        let db = db();
        ensure_builtin(&db).unwrap();
        start_session(&db, "", 8, 60, 5).unwrap();
        run_sweep(&db, "Task finished. Nothing was asked");
        assert!(store::get_bool(&db, "autonomous"), "without a task there is nothing to finish");
        start_session(&db, "Sort my notes", 8, 60, 5).unwrap();
        run_sweep(&db, "Task finished. Every note has an answer.");
        assert!(!store::get_bool(&db, "autonomous"));
    }

    #[test]
    fn check_now_and_a_run_from_before_do_not_use_up_a_session() {
        let db = db();
        ensure_builtin(&db).unwrap();
        start_session(&db, "Old task", 8, 60, 5).unwrap();
        let old = claim_due(&db, Local::now()).into_iter().find(|j| j.id == SWEEP).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        start_session(&db, "New task", 8, 60, 1).unwrap();
        assert!(finish(&db, &old, true, "Task finished. The old one", Local::now()));
        assert_eq!((session(&db).done, store::get_bool(&db, "autonomous")), (0, true));
        sweep_once(&db).unwrap();
        assert_eq!(session_task(&db), None, "a single check only reads what is new");
        run_sweep(&db, "Read 3 messages");
        assert_eq!((session(&db).done, session_task(&db).as_deref()), (0, Some("New task")));
    }

    #[test]
    fn a_session_begun_while_a_check_waits_or_runs_still_gets_its_first_run() {
        let db = db();
        ensure_builtin(&db).unwrap();
        store::set(&db, "sweep.every_min", "240").unwrap();
        ensure_builtin(&db).unwrap();
        sweep_once(&db).unwrap();
        start_session(&db, "Task", 2, 120, 1).unwrap();
        assert_eq!(
            session_task(&db).as_deref(),
            Some("Task"),
            "a waiting check gives way to the session"
        );

        control(&db, SWEEP, "pause").unwrap();
        ensure_builtin(&db).unwrap();
        sweep_once(&db).unwrap();
        let now = Local::now();
        let check = claim_due(&db, now).into_iter().find(|j| j.id == SWEEP).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        start_session(&db, "Task", 2, 30, 4).unwrap();
        assert!(finish(&db, &check, true, "read", Local::now()));
        ensure_builtin(&db).unwrap();
        assert!(due(&db, Local::now() + Duration::seconds(1)).iter().any(|j| j.id == SWEEP));
        assert_eq!(session(&db).done, 0);
    }

    #[test]
    fn a_failed_run_does_not_use_up_a_session_and_bold_text_still_ends_it() {
        let db = db();
        ensure_builtin(&db).unwrap();
        start_session(&db, "Task", 8, 60, 1).unwrap();
        let job = claim_due(&db, Local::now()).into_iter().find(|j| j.id == SWEEP).unwrap();
        assert!(finish(&db, &job, false, "The assistant engine is not ready", Local::now()));
        assert_eq!((session(&db).done, store::get_bool(&db, "autonomous")), (0, true));
        start_session(&db, "Task", 8, 60, 3).unwrap();
        run_sweep(&db, "**Task finished.** All done.");
        assert!(!store::get_bool(&db, "autonomous"));
    }

    #[test]
    fn claims_once_and_schedules_the_next_run_from_the_end() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let now = Local::now();
        let first = claim_due(&db, now);
        assert!(first.iter().any(|j| j.id == PROBES));
        assert!(!first.iter().any(|j| j.id == SWEEP), "the sweep is off until Autonomous is on");
        assert!(claim_due(&db, now).is_empty());
        let probes = first.iter().find(|j| j.id == PROBES).unwrap();
        finish(&db, probes, true, "all green", now);
        let later = now + Duration::hours(6);
        let again = claim_due(&db, later);
        assert_eq!(again.iter().filter(|j| j.id == PROBES).count(), 1);
        finish(&db, again.iter().find(|j| j.id == PROBES).unwrap(), true, "ok", later);
        assert!(claim_due(&db, later + Duration::minutes(4)).iter().all(|j| j.id != PROBES));
        assert!(claim_due(&db, later + Duration::minutes(5)).iter().any(|j| j.id == PROBES));
    }

    #[test]
    fn a_crashed_claim_is_taken_over_after_its_limit() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let now = Local::now();
        let old = claim_due(&db, now).into_iter().find(|j| j.id == PROBES).unwrap();
        assert!(claim_due(&db, now + Duration::minutes(9)).iter().all(|j| j.id != PROBES));
        let new = claim_due(&db, now + Duration::minutes(11))
            .into_iter()
            .find(|j| j.id == PROBES)
            .unwrap();
        assert!(!finish(&db, &old, false, "late", now + Duration::minutes(12)));
        assert!(finish(&db, &new, true, "ok", now + Duration::minutes(12)));
        assert_eq!(recent_runs(&db).iter().filter(|r| r.job_id == PROBES).count(), 1);
    }

    #[test]
    fn a_reminder_fires_once_and_the_sweep_follows_autonomous() {
        let db = db();
        ensure_builtin(&db).unwrap();
        let at = (Local::now() + Duration::minutes(30)).format("%Y-%m-%d %H:%M").to_string();
        let r = add_reminder(&db, &at, "Call Priya about the pond", None, "me").unwrap();
        assert!(claim_due(&db, Local::now()).iter().all(|j| j.id != r.id));
        let fired = claim_due(&db, Local::now() + Duration::minutes(31));
        let job = fired.iter().find(|j| j.id == r.id).unwrap();
        finish(&db, job, true, "notified", Local::now());
        assert!(claim_due(&db, Local::now() + Duration::days(1)).iter().all(|j| j.id != r.id));
        assert!(add_reminder(&db, "2020-01-01 10:00", "x", None, "me").is_err());
        let r2 = add_reminder(&db, &at, "Second", None, "me").unwrap();
        let later = Local::now() + Duration::minutes(31);
        let seen = due(&db, later).into_iter().find(|j| j.id == r2.id).unwrap();
        cancel(&db, &r2.id).unwrap();
        assert!(claim(&db, &seen, later).is_none());
        store::set(&db, "autonomous", "true").unwrap();
        ensure_builtin(&db).unwrap();
        assert!(list(&db).iter().find(|j| j.id == SWEEP).unwrap().enabled);
    }

    #[test]
    fn custom_schedule_survives_restart_pauses_edits_and_deletes() {
        let db = db();
        ensure_builtin(&db).unwrap();
        assert!(add_custom(&db, "", 60, "notify", "Check", "me").is_err());
        assert!(add_custom(&db, "Morning check", 2, "notify", "Check", "me").is_err());
        assert!(add_custom(&db, "Morning check", 60, "shell", "Check", "me").is_err());
        assert!(add_custom(&db, "Morning check", 60, "prompt", "   ", "me").is_err());

        let created = add_custom(&db, "Morning check", 60, "notify", "Check updates", "me").unwrap();
        assert!(created.id.starts_with(CUSTOM_PREFIX));
        assert_eq!(created.kind, "recurring");
        assert_eq!(created.created_by, "me");
        assert_eq!(
            parse_custom(created.detail.as_deref()),
            Some(CustomSpec {
                mode: "notify".into(),
                body: "Check updates".into()
            })
        );

        ensure_builtin(&db).unwrap();
        assert!(list(&db).iter().any(|j| j.id == created.id));

        let due_time = Local::now() + Duration::minutes(61);
        assert!(due(&db, due_time).iter().any(|j| j.id == created.id));
        control(&db, &created.id, "pause").unwrap();
        assert!(due(&db, due_time).iter().all(|j| j.id != created.id));

        control(&db, &created.id, "resume").unwrap();
        let claimed = claim_due(&db, due_time).into_iter().find(|j| j.id == created.id).unwrap();
        assert!(cancel(&db, &created.id).is_err());
        assert!(finish(&db, &claimed, true, "Notified: Check updates", due_time));
        assert!(due(&db, due_time + Duration::minutes(30)).iter().all(|j| j.id != created.id));

        let updated = update_custom(&db, &created.id, "Fast check", 15, "prompt", "Summarize new mail").unwrap();
        assert_eq!(updated.title, "Fast check");
        assert_eq!(updated.every_min, Some(15));
        assert_eq!(
            parse_custom(updated.detail.as_deref()),
            Some(CustomSpec {
                mode: "prompt".into(),
                body: "Summarize new mail".into()
            })
        );
        let rescheduled = parse(updated.next_run.as_deref().unwrap()).unwrap();
        assert!(rescheduled <= due_time + Duration::minutes(16));

        assert!(cancel(&db, PROBES).is_err());
        assert!(update_custom(&db, PROBES, "Hack", 10, "notify", "x").is_err());

        cancel(&db, &created.id).unwrap();
        ensure_builtin(&db).unwrap();
        assert!(list(&db).iter().all(|j| j.id != created.id));
    }

    #[test]
    fn changing_sweep_interval_reschedules_next_run() {
        let db = db();
        ensure_builtin(&db).unwrap();
        start_session(&db, "", 8, 120, 8).unwrap();
        let now = Local::now();
        let claimed = claim_due(&db, now).into_iter().find(|j| j.id == SWEEP).unwrap();
        assert!(finish(&db, &claimed, true, "ok", now));
        let before = parse(list(&db).into_iter().find(|j| j.id == SWEEP).unwrap().next_run.as_deref().unwrap()).unwrap();
        assert!(before > now + Duration::minutes(100));

        store::set(&db, "sweep.every_min", "30").unwrap();
        ensure_builtin(&db).unwrap();
        let after = parse(list(&db).into_iter().find(|j| j.id == SWEEP).unwrap().next_run.as_deref().unwrap()).unwrap();
        assert!(after <= now + Duration::minutes(31));
    }
}
