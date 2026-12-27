
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use super::Res;
use super::paths::device;
use super::stamp::{Stamp, digest};

pub const PRIORITIES: [&str; 4] = ["Normal", "Medium", "High", "Red flag"];
pub const DONE_LANE: &str = "done";

pub fn desk_dir(workspace: &Path) -> PathBuf {
    workspace.join("Best Boy")
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Tag {
    pub text: String,
    #[serde(default = "neutral")]
    pub tone: String,
}
fn neutral() -> String {
    "neutral".into()
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub channel: String,
    #[serde(default, deserialize_with = "texts")]
    pub to: Vec<String>,
    #[serde(default, deserialize_with = "texts")]
    pub cc: Vec<String>,
    #[serde(default, deserialize_with = "text")]
    pub subject: String,
    #[serde(default, deserialize_with = "text")]
    pub text: String,
    #[serde(default = "assistant")]
    pub author: String,
}
fn assistant() -> String {
    "assistant".into()
}

fn text<'de, D: serde::Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(d)?.unwrap_or_default())
}

fn tags<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<Tag>, D::Error> {
    Ok(Option::<Vec<Tag>>::deserialize(d)?.unwrap_or_default())
}

fn texts<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    Ok(Option::<Vec<Option<String>>>::deserialize(d)?.unwrap_or_default().into_iter().flatten().collect())
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Brief {
    #[serde(default, deserialize_with = "text")]
    pub what: String,
    #[serde(default, deserialize_with = "text")]
    pub why: String,
    #[serde(default, deserialize_with = "text")]
    pub who: String,
    #[serde(default, deserialize_with = "text")]
    pub stake: String,
    #[serde(default, deserialize_with = "text")]
    pub when: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Card {
    pub id: String,
    #[serde(default = "now_lane")]
    pub lane: String,
    #[serde(rename = "type", default = "task")]
    pub kind: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    #[serde(default, deserialize_with = "tags")]
    pub tags: Vec<Tag>,
    #[serde(default, deserialize_with = "texts")]
    pub answers: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft: Option<Draft>,
    #[serde(default, deserialize_with = "texts")]
    pub attachments: Vec<String>,
    #[serde(rename = "dedupeKey", default, skip_serializing_if = "Option::is_none")]
    pub dedupe_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brief: Option<Brief>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    #[serde(default, skip_serializing)]
    pub thread: Vec<Value>,
}
fn now_lane() -> String {
    "now".into()
}
fn task() -> String {
    "task".into()
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Lane {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    #[serde(default)]
    pub version: u32,
    pub generated_at: String,
    #[serde(default)]
    pub writer: String,
    pub lanes: Vec<Lane>,
    pub cards: Vec<Card>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Event {
    pub ts: String,
    #[serde(default)]
    pub machine: String,
    pub card: String,
    pub action: String,
    #[serde(default)]
    pub value: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<Value>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Note {
    pub id: String,
    pub ts: String,
    pub text: String,
    pub machine: String,
    pub images: Vec<String>,
    pub by: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub re: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub relays: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SendState {
    None,
    Handed { at: String, detail: String },
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CardView {
    #[serde(flatten)]
    pub card: Card,
    pub done: bool,
    pub done_at: Option<String>,
    pub answer: Option<String>,
    pub notes: Vec<Note>,
    pub priority: String,
    pub edited_by_me: bool,
    pub send: SendState,
    pub proposed: bool,
    pub since: String,
    pub parked_until: Option<String>,
}

pub fn new_id(prefix: &str) -> String {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    format!("{prefix}-{}-{}-{n}", chrono::Local::now().format("%Y%m%d%H%M%S%3f"), std::process::id())
}

impl CardView {
    pub fn lane(&self) -> &str {
        if self.done { DONE_LANE } else { &self.card.lane }
    }
}

pub fn parse_events<S: AsRef<str>>(lines: &[S]) -> Vec<Event> {
    let mut out: Vec<Event> = lines.iter().filter_map(|l| serde_json::from_str::<Event>(l.as_ref()).ok()).collect();
    out.sort_by(|a, b| a.ts.cmp(&b.ts));
    out
}

fn note_of(e: &Event) -> Note {
    entry(&e.card, &e.value, &e.ts, &e.machine, e.by.as_deref().unwrap_or("me"))
}

fn neutral_id(card: &str, id: &str) -> String {
    use sha2::{Digest, Sha256};
    if !id.starts_with("mail-") && !id.contains('@') {
        return id.into();
    }
    let hash = Sha256::digest(format!("{card}\n{id}"));
    format!("m-{}", hash.iter().take(12).map(|b| format!("{b:02x}")).collect::<String>())
}

fn entry(card: &str, value: &Value, ts: &str, machine: &str, by: &str) -> Note {
    let part = |key: &str| value[key].as_str().map(str::trim).filter(|x| !x.is_empty()).map(String::from);
    Note {
        id: part("id").map(|id| neutral_id(card, &id)).unwrap_or_else(|| ts.to_string()),
        ts: part("at").and_then(|at| instant(&at)).unwrap_or_else(|| ts.to_string()),
        text: value.as_str().map(String::from).or_else(|| part("text")).unwrap_or_default(),
        machine: machine.into(),
        images: strings(&value["images"]).unwrap_or_default(),
        by: by.into(),
        re: part("re").map(|id| neutral_id(card, &id)),
        from: part("from"),
        to: part("to"),
        channel: part("channel"),
        relays: part("relays"),
        link: part("link"),
    }
}

fn instant(at: &str) -> Option<String> {
    if let Ok(t) = chrono::DateTime::parse_from_rfc3339(at) {
        return Some(utc(t.to_utc()));
    }
    super::store::parse_minute_or_day(at)?.and_local_timezone(chrono::Local).earliest().map(|t| utc(t.to_utc()))
}

fn utc(t: chrono::DateTime<chrono::Utc>) -> String {
    t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn retell(notes: &mut Vec<Note>, e: &Event) {
    match e.action.as_str() {
        "note" => keep(notes, note_of(e)),
        "note_edit" => {
            let id = neutral_id(&e.card, e.value["id"].as_str().unwrap_or_default());
            let text = e.value["text"].as_str().unwrap_or_default().trim();
            if text.is_empty() {
                notes.retain(|n| n.id != id || n.by != "me");
            } else if let Some(n) = notes.iter_mut().find(|n| n.id == id && n.by == "me") {
                n.text = text.into();
            }
        }
        _ => {}
    }
}

fn keep(notes: &mut Vec<Note>, note: Note) {
    match notes.iter_mut().find(|n| n.id == note.id) {
        Some(old) => *old = note,
        None => notes.push(note),
    }
}

fn filled(text: &str) -> Option<String> {
    Some(text.trim().to_string()).filter(|t| !t.is_empty())
}

pub fn strings(v: &Value) -> Option<Vec<String>> {
    Some(v.as_array()?.iter().filter_map(|x| x.as_str().map(String::from)).collect())
}

fn as_text(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

pub fn reduce(board: &Board, events: &[Event]) -> Vec<CardView> {
    let fresh = |c: &Card, proposed: bool, since: &str| CardView {
        done: c.lane == DONE_LANE,
        done_at: None,
        answer: None,
        notes: c.thread.iter().fold(vec![], |mut notes, v| {
            keep(&mut notes, entry(&c.id, v, since, &board.writer, "assistant"));
            notes
        }),
        priority: if c.tags.iter().any(|t| t.text.trim().eq_ignore_ascii_case("urgent")) { "High" } else { "Normal" }.into(),
        edited_by_me: false,
        send: SendState::None,
        proposed,
        since: since.to_string(),
        parked_until: None,
        card: c.clone(),
    };
    let mut order: Vec<String> = vec![];
    let mut cards = std::collections::HashMap::new();
    for c in &board.cards {
        order.push(c.id.clone());
        cards.insert(c.id.clone(), fresh(c, false, &board.generated_at));
    }
    for e in events {
        if e.action == "propose" {
            if let Ok(c) = serde_json::from_value::<Card>(e.value.clone())
                && !cards.contains_key(&c.id)
                && !c.dedupe_key.as_ref().is_some_and(|k| cards.values().any(|v: &CardView| !v.done && v.card.dedupe_key.as_ref() == Some(k)))
            {
                order.push(c.id.clone());
                let mut view = fresh(&c, true, &e.ts);
                if let Some(p) = e.value["priority"].as_str().filter(|p| PRIORITIES.contains(p)) {
                    view.priority = p.into();
                }
                cards.insert(c.id.clone(), view);
            }
            continue;
        }
        let Some(c) = cards.get_mut(&e.card) else { continue };
        match e.action.as_str() {
            "done" => {
                c.done = true;
                c.done_at = Some(e.ts.clone());
            }
            "undone" => {
                c.done = false;
                c.done_at = None;
            }
            "answer" => {
                c.answer = Some(as_text(&e.value));
                c.done = true;
                c.done_at = Some(e.ts.clone());
            }
            "priority" => {
                if let Some(p) = e.value.as_str().filter(|p| PRIORITIES.contains(p)) {
                    c.priority = p.into();
                }
            }
            "note" | "note_edit" => retell(&mut c.notes, e),
            "brief" => {
                if let Ok(b) = serde_json::from_value::<Brief>(e.value["brief"].clone()) {
                    c.card.brief = Some(b);
                }
                if let Some(next) = e.value["next"].as_str() {
                    c.card.next = filled(next);
                }
                if let Some(link) = e.value["link"].as_str() {
                    c.card.link = filled(link);
                }
            }
            "revise" => {
                if let Some(title) = e.value["title"].as_str().and_then(filled) {
                    c.card.title = title;
                }
                if let Some(due) = e.value["due"].as_str() {
                    c.card.due = filled(due);
                }
            }
            "park" => c.parked_until = e.value.as_str().and_then(instant),
            "move" => {
                if let Value::String(l) = &e.value {
                    c.card.lane = l.clone();
                }
            }
            "edit" => {
                if let (Some(d), Value::Object(o)) = (c.card.draft.as_mut(), &e.value) {
                    if let Some(t) = o.get("text").and_then(Value::as_str) {
                        d.text = t.to_string();
                    }
                    if let Some(to) = o.get("to").and_then(strings) {
                        d.to = to;
                    }
                    if let Some(s) = o.get("subject").and_then(Value::as_str) {
                        d.subject = s.to_string();
                    }
                    if let Some(cc) = o.get("cc").and_then(strings) {
                        d.cc = cc;
                    }
                    c.edited_by_me = e.by.as_deref().unwrap_or("me") == "me";
                }
            }
            "handed" => c.send = SendState::Handed { at: e.ts.clone(), detail: as_text(&e.value) },
            _ => {}
        }
    }
    for c in cards.values_mut() {
        c.notes.sort_by(|a, b| a.ts.cmp(&b.ts));
    }
    order.into_iter().filter_map(|id| cards.remove(&id)).collect()
}

pub struct DeskFiles {
    pub board: Option<String>,
    pub events: Vec<String>,
    pub rev: Option<u64>,
}

fn is_log(name: &str) -> bool {
    name.strip_prefix("events-").and_then(|r| r.strip_suffix(".jsonl")).is_some_and(is_device)
}

const LANES: [(&str, &str, &str); 7] = [
    ("now", "Now", "Do these first"),
    ("calls", "Calls", "Who to ring"),
    ("answers", "One-word answers", "Tap one"),
    ("drafts", "Drafts", "Read, then send yourself"),
    ("waiting", "Waiting on others", "Someone owes you"),
    ("later", "Later", ""),
    (DONE_LANE, "Done", ""),
];

pub fn begin(workspace: &Path) -> Res<()> {
    let dir = desk_dir(workspace);
    super::paths::no_links(workspace, &dir.join("board.json"))?;
    fs::create_dir_all(&dir)?;
    let lanes = LANES.map(|(id, title, hint)| Lane { id: id.into(), title: title.into(), hint: Some(hint.to_string()).filter(|h| !h.is_empty()) });
    let board = Board { version: 1, generated_at: utc(chrono::Utc::now()), writer: device().into(), lanes: lanes.into(), cards: vec![] };
    match OpenOptions::new().write(true).create_new(true).open(dir.join("board.json")) {
        Ok(mut f) => Ok(f.write_all(serde_json::to_string_pretty(&board)?.as_bytes())?),
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        Err(e) => Err(format!("{}: {e}", dir.display()).into()),
    }
}

pub fn is_device(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric())
}

pub fn revision(workspace: &Path) -> Option<u64> {
    let dir = desk_dir(workspace);
    let mut names = vec!["board.json".to_string()];
    for entry in fs::read_dir(&dir).ok()? {
        names.push(entry.ok()?.file_name().to_string_lossy().to_string());
    }
    names.retain(|n| n == "board.json" || is_log(n));
    names.sort();
    names.dedup();
    let files: Option<Vec<_>> = names.into_iter().map(|n| Some((Stamp::of(&fs::metadata(dir.join(&n)).ok()?), n))).collect();
    Some(digest(&(workspace, files?)))
}

pub fn load(workspace: &Path) -> Res<DeskFiles> {
    let dir = desk_dir(workspace);
    let mut rev = revision(workspace);
    let board = fs::read_to_string(dir.join("board.json")).ok();
    let mut names: Vec<String> = fs::read_dir(&dir)
        .map_err(|e| format!("{}: {e}", dir.display()))?
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| is_log(n))
        .collect();
    names.sort();
    let mut events = vec![];
    for n in names {
        match fs::read(dir.join(&n)) {
            Ok(bytes) => events.extend(bytes.split(|b| *b == b'\n').filter_map(|l| std::str::from_utf8(l).ok()).filter(|l| !l.trim().is_empty()).map(String::from)),
            Err(_) => rev = None,
        }
    }
    Ok(DeskFiles { board, events, rev })
}

pub struct Desk {
    pub board: Board,
    pub cards: Vec<CardView>,
}

pub fn read(workspace: &Path) -> Res<Desk> {
    Ok(read_with_rev(workspace)?.0)
}

pub fn read_with_rev(workspace: &Path) -> Res<(Desk, Option<u64>)> {
    let files = load(workspace)?;
    let text = files.board.ok_or("No board.json in the workspace's Best Boy folder. Choose the workspace again to start a new board.")?;
    let board: Board = serde_json::from_str(&text).map_err(|e| format!("board.json: {e}"))?;
    let cards = reduce(&board, &parse_events(&files.events));
    Ok((Desk { board, cards }, files.rev))
}

pub fn append(workspace: &Path, e: &Event) -> Res<()> {
    let line = serde_json::to_string(e).map_err(|x| x.to_string())?;
    append_line(workspace, &line)
}

pub fn append_line(workspace: &Path, line: &str) -> Res<()> {
    if line.contains('\n') {
        return Err("event must be one line".into());
    }
    let parsed: Event = serde_json::from_str(line).map_err(|e| format!("event is not a board event: {e}"))?;
    let line = &serde_json::to_string(&Event { machine: device().into(), ..parsed })?;
    let path = desk_dir(workspace).join(format!("events-{}.jsonl", device()));
    super::paths::no_links(workspace, &path)?;
    let mut f = OpenOptions::new().create(true).read(true).append(true).open(&path)?;
    f.lock()?;
    let torn = {
        use std::io::{Read, Seek, SeekFrom};
        let len = f.metadata().map(|m| m.len()).unwrap_or(0);
        let mut last = [0u8; 1];
        len > 0 && f.seek(SeekFrom::Start(len - 1)).is_ok() && f.read_exact(&mut last).is_ok() && last[0] != b'\n'
    };
    let r = f.write_all(format!("{}{line}\n", if torn { "\n" } else { "" }).as_bytes());
    let _ = f.unlock();
    Ok(r?)
}

pub fn context(workspace: &Path) -> String {
    read(workspace).map(|d| summary(&d)).unwrap_or_else(|e| e.0)
}

fn summary(d: &Desk) -> String {
    let lanes: Vec<String> = d.board.lanes.iter().map(|l| format!("{} = {}", l.id, l.title)).collect();
    let open: Vec<String> = d
        .cards
        .iter()
        .filter(|c| !c.done)
        .take(80)
        .map(|c| {
            let project = c.card.project.as_ref().map(|p| format!(" ({p})")).unwrap_or_default();
            let due = c.card.due.as_ref().map(|x| format!(" due {x}")).unwrap_or_default();
            format!("- [{}] {} {}: {}{project}{due}", c.lane(), c.card.id, c.card.kind, c.card.title)
        })
        .collect();
    format!("Board written {}. Lanes: {}\nOpen cards (id after the lane):\n{}", d.board.generated_at, lanes.join("; "), open.join("\n"))
}

pub fn event(card: &str, action: &str, value: Value, by: &str) -> Event {
    Event {
        ts: utc(chrono::Utc::now()),
        machine: device().into(),
        card: card.into(),
        action: action.into(),
        value,
        by: Some(by.into()),
        snapshot: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn board() -> Board {
        serde_json::from_value(json!({
            "version": 1, "generatedAt": "2037-05-16T07:00:00Z", "writer": "mac",
            "lanes": [{"id":"now","title":"Now"},{"id":"drafts","title":"Drafts"},{"id":"done","title":"Done"}],
            "cards": [
                {"id":"t1","lane":"now","type":"task","title":"Check the plan"},
                {"id":"q1","lane":"now","type":"decision","title":"Which stone?","answers":["A","B"]},
                {"id":"d1","lane":"drafts","type":"draft","title":"Reply to Sam","draft":{"channel":"message","to":["Sam Lee"],"text":"On my way","author":"assistant"}}
            ]
        }))
        .unwrap()
    }
    fn ev(card: &str, action: &str, value: Value, ts: &str) -> Event {
        Event { ts: ts.into(), machine: device().into(), card: card.into(), action: action.into(), value, by: None, snapshot: None }
    }
    fn get<'a>(v: &'a [CardView], id: &str) -> &'a CardView {
        v.iter().find(|c| c.card.id == id).unwrap()
    }

    #[test]
    fn a_card_tells_its_story_in_the_order_things_were_said() {
        let mut b = board();
        b.cards[0].thread = vec![
            json!({"id":"k2","at":"2027-04-06T10:00:00Z","from":"Ines","channel":"email","text":"Grapes. Pears need a ladder.","re":"k1"}),
            json!({"id":"k1","at":"2027-04-05T09:00:00Z","from":"Rafi","channel":"email","text":"Pears would suit that wall."}),
        ];
        let events = [
            ev("t1", "note", json!({"text":"Buy wire"}), "2027-04-07T08:00:00.000Z"),
            ev("t1", "note", json!({"id":"k3","at":"2027-04-05T15:00:00Z","from":"Rafi","text":"It is warm there until the evening"}), "2027-04-07T08:01:00.000Z"),
            ev("t1", "note_edit", json!({"id":"2027-04-07T08:00:00.000Z","text":"Buy wire, both need it"}), "2027-04-07T08:02:00.000Z"),
            ev("t1", "note_edit", json!({"id":"k1","text":""}), "2027-04-07T08:03:00.000Z"),
            ev("t1", "brief", json!({"brief":{"what":"Pears or grapes","why":"They do not agree","who":"Rafi and Ines","stake":"A bare wall all summer","when":"Not stated"},"next":"Taste both","link":"mail:wall@example.com"}), "2027-04-07T08:04:00.000Z"),
        ];
        let v = reduce(&b, &events);
        let c = get(&v, "t1");
        let told: Vec<_> = c.notes.iter().map(|n| (n.id.as_str(), n.re.as_deref(), n.text.as_str())).collect();
        assert_eq!(
            told,
            [
                ("k1", None, "Pears would suit that wall."),
                ("k3", None, "It is warm there until the evening"),
                ("k2", Some("k1"), "Grapes. Pears need a ladder."),
                ("2027-04-07T08:00:00.000Z", None, "Buy wire, both need it"),
            ]
        );
        assert_eq!(c.card.brief.as_ref().unwrap().stake, "A bare wall all summer");
        assert_eq!(c.card.next.as_deref(), Some("Taste both"));
        assert_eq!(c.card.link.as_deref(), Some("mail:wall@example.com"));
    }

    #[test]
    fn an_urgent_tag_is_high_priority_until_the_owner_says_otherwise() {
        let mut b = board();
        b.cards[0].tags = vec![Tag { text: "Urgent".into(), tone: "red".into() }];
        assert_eq!(get(&reduce(&b, &[]), "t1").priority, "High");
        let calm = [ev("t1", "priority", json!("Normal"), "2037-05-23T05:01:00.000Z")];
        assert_eq!(get(&reduce(&b, &calm), "t1").priority, "Normal");
    }

    #[test]
    fn a_card_is_renamed_redated_parked_and_brought_back() {
        let at = |n: u8| format!("2037-05-23T05:0{n}:00.000Z");
        let mut events = vec![
            ev("t1", "revise", json!({"title":"Count the tulips","due":"2037-05-24"}), &at(1)),
            ev("t1", "revise", json!({"title":" "}), &at(2)),
            ev("t1", "park", json!("2037-05-24T06:00:00Z"), &at(3)),
        ];
        let parked = reduce(&board(), &events);
        let c = get(&parked, "t1");
        assert_eq!((c.card.title.as_str(), c.card.due.as_deref()), ("Count the tulips", Some("2037-05-24")));
        assert_eq!(c.parked_until.as_deref(), Some("2037-05-24T06:00:00.000Z"));
        events.push(ev("t1", "revise", json!({"due":""}), &at(4)));
        events.push(ev("t1", "park", Value::Null, &at(5)));
        let back = reduce(&board(), &events);
        assert_eq!((get(&back, "t1").card.due.as_deref(), get(&back, "t1").parked_until.as_deref()), (None, None));
    }

    #[test]
    fn a_null_where_text_belongs_reads_as_empty() {
        let b: Board = serde_json::from_value(json!({
            "generatedAt": "t", "lanes": [], "cards": [{"id":"d","title":"x","tags":null,"answers":null,"draft":{"channel":"message","to":["A", null],"cc":null,"subject":null,"text":"hi","author":"assistant"}}]
        }))
        .unwrap();
        let d = b.cards[0].draft.as_ref().unwrap();
        assert_eq!((d.subject.as_str(), d.to.clone()), ("", vec!["A".to_string()]));
    }

    #[test]
    fn ticks_unticks_and_answers() {
        let v = reduce(&board(), &[ev("t1", "done", Value::Null, "2037-05-16T08:00:00Z"), ev("q1", "answer", json!("B"), "2037-05-16T08:01:00Z")]);
        assert!(get(&v, "t1").done);
        assert_eq!(get(&v, "t1").lane(), "done");
        assert_eq!(get(&v, "t1").done_at.as_deref(), Some("2037-05-16T08:00:00Z"));
        assert_eq!(get(&v, "q1").answer.as_deref(), Some("B"));
        let back = reduce(&board(), &[ev("t1", "done", Value::Null, "2037-05-16T08:00:00Z"), ev("t1", "undone", Value::Null, "2037-05-16T08:01:00Z")]);
        assert!(!get(&back, "t1").done);
    }

    #[test]
    fn orders_two_machines_by_time_and_skips_a_torn_line() {
        let lines = [
            json!({"ts":"2037-05-16T09:00:00Z","machine":"mac","card":"t1","action":"undone","value":null}).to_string(),
            json!({"ts":"2037-05-16T08:00:00Z","machine":"pc","card":"t1","action":"done","value":null}).to_string(),
            "{\"torn".to_string(),
        ];
        let v = reduce(&board(), &parse_events(&lines));
        assert!(!get(&v, "t1").done);
    }

    #[test]
    fn adds_a_proposed_card_once() {
        let card = json!({"id":"a1","lane":"now","type":"task","title":"New"});
        let v = reduce(&board(), &[ev("a1", "propose", card.clone(), "2037-05-16T08:00:00Z"), ev("a1", "propose", card, "2037-05-16T08:01:00Z")]);
        assert_eq!(v.iter().filter(|c| c.card.id == "a1").count(), 1);
        assert!(get(&v, "a1").proposed);
        assert_eq!(get(&v, "a1").since, "2037-05-16T08:00:00Z");
    }

    #[test]
    fn a_dedupe_key_is_proposed_once() {
        let a = json!({"id":"a1","title":"Chase the permit","dedupeKey":"permit"});
        let b = json!({"id":"a2","title":"Chase the permit again","dedupeKey":"permit"});
        let v = reduce(&board(), &[ev("a1", "propose", a, "2037-05-16T08:00:00Z"), ev("a2", "propose", b, "2037-05-16T09:00:00Z")]);
        assert!(v.iter().any(|c| c.card.id == "a1"));
        assert!(!v.iter().any(|c| c.card.id == "a2"));
    }

    #[test]
    fn an_edit_by_the_owner_is_marked_and_the_assistants_is_not() {
        let v = reduce(&board(), &[ev("d1", "edit", json!({"text":"Late"}), "2037-05-16T08:00:00Z")]);
        assert_eq!(get(&v, "d1").card.draft.as_ref().unwrap().text, "Late");
        assert!(get(&v, "d1").edited_by_me);
        let mut by_ai = ev("d1", "edit", json!({"text":"Later"}), "2037-05-16T08:00:00Z");
        by_ai.by = Some("assistant".into());
        assert!(!get(&reduce(&board(), &[by_ai]), "d1").edited_by_me);
    }

    #[test]
    fn notes_keep_their_images_and_unknown_events_are_ignored() {
        let v = reduce(
            &board(),
            &[
                ev("t1", "note", json!("plain"), "2037-05-16T08:00:00Z"),
                ev("t1", "note", json!({"text":"the stone","images":["Best Boy/attachments/2037-12/a.png"]}), "2037-05-16T08:01:00Z"),
                ev("d1", "from-a-newer-version", Value::Null, "2037-05-16T08:02:00Z"),
            ],
        );
        let t = get(&v, "t1");
        assert_eq!(t.notes.len(), 2);
        assert_eq!(t.notes[1].images, vec!["Best Boy/attachments/2037-12/a.png"]);
        assert_eq!(get(&v, "d1").send, SendState::None);
    }

    #[test]
    fn a_closed_matter_may_return() {
        let b = board();
        let card = |id: &str| json!({"id": id, "lane":"now","type":"task","title":"Approve the plan","dedupeKey":"plan"});
        let open = reduce(&b, &[ev("", "propose", card("a1"), "2037-05-16T08:00:00Z"), ev("", "propose", card("a2"), "2037-05-16T08:01:00Z")]);
        assert!(open.iter().all(|c| c.card.id != "a2"), "an open matter is proposed once");
        let closed = reduce(&b, &[ev("", "propose", card("a1"), "2037-05-16T08:00:00Z"), ev("a1", "done", Value::Null, "2037-05-16T08:01:00Z"), ev("", "propose", card("a2"), "2037-05-16T08:02:00Z")]);
        assert!(closed.iter().any(|c| c.card.id == "a2"), "a closed matter may come back");
    }

    #[test]
    fn a_story_entry_from_a_mail_never_carries_the_mails_id() {
        let mail = "mail-INBOX.7.rosa@example.com";
        let card = |id: &str| json!({"id": id, "lane": "now", "type": "task", "title": id, "thread": [{"id": mail, "text": "Pond?"}]});
        let answer = ev("a1", "note", json!({"id": "n1", "text": "Yes", "re": mail}), "2037-05-16T08:02:00Z");
        let cards = reduce(&board(), &[ev("", "propose", card("a1"), "2037-05-16T08:00:00Z"), ev("", "propose", card("a2"), "2037-05-16T08:01:00Z"), answer]);
        let of = |id: &str| cards.iter().find(|c| c.card.id == id).unwrap().notes.clone();
        let (a, b) = (of("a1"), of("a2"));
        assert_eq!((a.len(), a[1].re.as_ref()), (2, Some(&a[0].id)), "the answer still points at the mail");
        assert_ne!(a[0].id, b[0].id, "two cards from one mail cannot be matched to each other");
        assert!(a.iter().chain(&b).all(|n| !n.id.contains('@') && !n.id.contains("INBOX")));
        assert_eq!(neutral_id("a1", &a[0].id), a[0].id);
    }

    #[cfg(unix)]
    #[test]
    fn the_board_is_never_written_through_a_link() {
        use std::os::unix::fs::symlink;
        let root = std::env::temp_dir().join(format!("desk-links-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let other = root.join("other");
        fs::create_dir_all(&other).unwrap();
        let (folder, file) = (root.join("folder"), root.join("file"));
        fs::create_dir_all(&folder).unwrap();
        symlink(&other, desk_dir(&folder)).unwrap();
        let note = event("t1", "note", json!("hi"), "me");
        assert!(begin(&folder).unwrap_err().contains("is a link"));
        assert!(append(&folder, &note).unwrap_err().contains("is a link"));
        begin(&file).unwrap();
        symlink(other.join("new"), desk_dir(&file).join(format!("events-{}.jsonl", device()))).unwrap();
        assert!(append(&file, &note).unwrap_err().contains("is a link"));
        fs::remove_file(desk_dir(&file).join("board.json")).unwrap();
        symlink(other.join("board"), desk_dir(&file).join("board.json")).unwrap();
        assert!(begin(&file).unwrap_err().contains("is a link"));
        assert_eq!(fs::read_dir(&other).unwrap().count(), 0);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_torn_line_is_ended_and_conflict_copies_are_not_logs() {
        let dir = std::env::temp_dir().join(format!("desk-torn-{}", std::process::id()));
        fs::create_dir_all(desk_dir(&dir)).unwrap();
        fs::write(desk_dir(&dir).join(format!("events-{}.jsonl", device())), "{\"ts\":\"2037-05-16T08:00:00Z\",\"mach").unwrap();
        fs::write(desk_dir(&dir).join("events-mac-Rosa's MacBook.jsonl"), event("t1", "done", Value::Null, "me").ts + "\n").unwrap();
        append(&dir, &event("t1", "note", json!("hi"), "me")).unwrap();
        let files = load(&dir).unwrap();
        assert_eq!(parse_events(&files.events).len(), 1, "the torn line stays apart; the conflict copy is not read");
        assert_ne!(new_id("a"), new_id("a"));
        let mut bytes = fs::read(desk_dir(&dir).join(format!("events-{}.jsonl", device()))).unwrap();
        bytes.extend_from_slice("{\"ts\":\"2037-05-16T09:00:00Z\",\"note\":\"س".as_bytes().split_last().unwrap().1);
        bytes.push(b'\n');
        fs::write(desk_dir(&dir).join(format!("events-{}.jsonl", device())), bytes).unwrap();
        assert_eq!(parse_events(&load(&dir).unwrap().events).len(), 1);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn two_writers_append_whole_lines() {
        let dir = std::env::temp_dir().join(format!("desk-append-{}", std::process::id()));
        fs::create_dir_all(desk_dir(&dir)).unwrap();
        let handles: Vec<_> = (0..4)
            .map(|t| {
                let dir = dir.clone();
                std::thread::spawn(move || {
                    for i in 0..200 {
                        let mut e = event(&format!("c{t}-{i}"), "note", json!("x".repeat(300)), "me");
                        e.ts = format!("2037-05-16T08:00:{:02}Z", i % 60);
                        append(&dir, &e).unwrap();
                    }
                })
            })
            .collect();
        for h in handles {
            h.join().unwrap();
        }
        let text = fs::read_to_string(desk_dir(&dir).join(format!("events-{}.jsonl", device()))).unwrap();
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 800);
        assert!(lines.iter().all(|l| serde_json::from_str::<Event>(l).is_ok()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_event_is_stamped_with_the_device_that_writes_it_and_a_board_begins_once() {
        let dir = std::env::temp_dir().join(format!("desk-begin-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        begin(&dir).unwrap();
        append_line(&dir, r#"{"ts":"2037-05-16T08:00:00Z","card":"c","action":"propose","value":{"id":"c","title":"First"}}"#).unwrap();
        begin(&dir).unwrap();
        let events = parse_events(&load(&dir).unwrap().events);
        assert_eq!(events[0].machine, device());
        let desk = read(&dir).unwrap();
        assert_eq!((desk.cards.len(), desk.board.lanes[0].id.as_str()), (1, "now"));
        fs::remove_dir_all(&dir).unwrap();
    }
}
