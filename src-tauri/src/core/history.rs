
use serde::Serialize;
use std::collections::HashSet;

use super::Res;
use super::desk::{self, Board, CardView, Event, Note};

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DoneItem {
    pub id: String,
    pub at: String,
    pub title: String,
    pub body: Option<String>,
    pub project: Option<String>,
    pub kind: String,
    pub answer: Option<String>,
    pub due: Option<String>,
    pub on_time: Option<bool>,
    pub since: Option<String>,
    pub notes: Vec<Note>,
    pub images: Vec<String>,
    pub source: String,
}

fn day_of(iso: &str) -> Option<chrono::NaiveDate> {
    chrono::DateTime::parse_from_rfc3339(iso)
        .map(|t| t.with_timezone(&chrono::Local).date_naive())
        .ok()
        .or_else(|| chrono::NaiveDate::parse_from_str(iso.get(..10)?, "%Y-%m-%d").ok())
}

fn on_time(closed: &str, due: Option<&str>) -> Option<bool> {
    let due = due.filter(|d| !d.is_empty())?;
    let (closed_day, due_day) = (day_of(closed)?, day_of(due)?);
    Some(closed_day <= due_day)
}

const IMAGE_EXT: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "heic"];

fn images_of(attachments: &[String], notes: &[Note]) -> Vec<String> {
    attachments
        .iter()
        .filter(|a| IMAGE_EXT.iter().any(|x| a.to_lowercase().ends_with(&format!(".{x}"))))
        .cloned()
        .chain(notes.iter().flat_map(|n| n.images.clone()))
        .collect()
}

fn from_view(c: &CardView, board_time: &str) -> DoneItem {
    let at = c.done_at.clone().unwrap_or_else(|| board_time.to_string());
    DoneItem {
        id: c.card.id.clone(),
        on_time: on_time(&at, c.card.due.as_deref()),
        at,
        title: c.card.title.clone(),
        body: c.card.body.clone(),
        project: c.card.project.clone(),
        kind: if c.answer.is_some() { "answer" } else { "done" }.into(),
        answer: c.answer.clone(),
        due: c.card.due.clone(),
        since: Some(c.since.clone()),
        images: images_of(&c.card.attachments, &c.notes),
        notes: c.notes.clone(),
        source: if c.done_at.is_some() { "app" } else { "board" }.into(),
    }
}

pub fn done(workspace: &std::path::Path) -> Res<Vec<DoneItem>> {
    let files = desk::load(workspace)?;
    let board: Board = serde_json::from_str(files.board.as_deref().ok_or("No board.json")?)?;
    let events = desk::parse_events(&files.events);
    let cards = desk::reduce(&board, &events);
    Ok(history(&board, &events, &cards))
}

fn history(board: &Board, events: &[Event], cards: &[CardView]) -> Vec<DoneItem> {
    let mut out: Vec<DoneItem> = cards.iter().filter(|c| c.done).map(|c| from_view(c, &board.generated_at)).collect();
    let mut have: HashSet<String> = out.iter().map(|i| i.id.clone()).collect();
    let mut gone: std::collections::HashMap<String, Option<&Event>> = std::collections::HashMap::new();
    for e in events {
        if have.contains(&e.card) {
            continue;
        }
        match e.action.as_str() {
            "done" | "answer" if e.snapshot.is_some() => {
                gone.insert(e.card.clone(), Some(e));
            }
            "undone" => {
                gone.insert(e.card.clone(), None);
            }
            _ => {}
        }
    }
    let mut notes_of: std::collections::HashMap<&str, Vec<Note>> = std::collections::HashMap::new();
    for e in events.iter().filter(|e| gone.contains_key(&e.card)) {
        desk::retell(notes_of.entry(e.card.as_str()).or_default(), e);
    }
    for (id, e) in gone {
        let Some(e) = e else { continue };
        let notes = notes_of.remove(id.as_str()).unwrap_or_default();
        let s = e.snapshot.as_ref().unwrap();
        let get = |k: &str| s.get(k).and_then(|v| v.as_str()).map(String::from);
        let due = get("due");
        out.push(DoneItem {
            id: id.clone(),
            on_time: on_time(&e.ts, due.as_deref()),
            at: e.ts.clone(),
            title: get("title").unwrap_or_else(|| id.clone()),
            body: get("body"),
            project: get("project"),
            kind: e.action.clone(),
            answer: (e.action == "answer").then(|| e.value.as_str().unwrap_or_default().to_string()),
            due,
            since: get("since"),
            images: desk::strings(&s["attachments"])
                .unwrap_or_default()
                .into_iter()
                .chain(notes.iter().flat_map(|n| n.images.clone()))
                .collect(),
            notes,
            source: "app".into(),
        });
        have.insert(id);
    }
    out.sort_by(|a, b| b.at.cmp(&a.at));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::desk::{parse_events, reduce};
    use serde_json::json;

    #[test]
    fn keeps_closed_cards_that_left_the_board_and_marks_on_time() {
        let board: Board = serde_json::from_value(json!({
            "generatedAt": "2037-05-16T07:00:00Z", "lanes": [], "cards": [{"id":"t1","title":"Check the plan","due":"2037-05-16"}]
        }))
        .unwrap();
        let lines = [
            json!({"ts":"2037-05-16T08:00:00Z","machine":"mac","card":"t1","action":"done","value":null,"snapshot":{"title":"Check the plan"}}).to_string(),
            json!({"ts":"2037-05-14T08:00:00Z","machine":"mac","card":"old","action":"note","value":{"text":"Mock-up","images":["Best Boy/attachments/2037-12/a.png"]}}).to_string(),
            json!({"ts":"2037-05-15T08:00:00Z","machine":"mac","card":"old","action":"answer","value":"B","snapshot":{"title":"Which stone?","project":"Harbour","due":"2037-05-14"}}).to_string(),
            json!({"ts":"2037-05-15T09:00:00Z","machine":"mac","card":"undo","action":"done","value":null,"snapshot":{"title":"Undone later"}}).to_string(),
            json!({"ts":"2037-05-15T10:00:00Z","machine":"mac","card":"undo","action":"undone","value":null}).to_string(),
        ];
        let events = parse_events(&lines);
        let cards = reduce(&board, &events);
        let h = history(&board, &events, &cards);
        assert_eq!(h[0].title, "Check the plan");
        assert_eq!(h[0].on_time, Some(true));
        let old = h.iter().find(|i| i.id == "old").unwrap();
        assert_eq!((old.answer.as_deref(), old.on_time), (Some("B"), Some(false)));
        assert_eq!((old.notes.len(), old.images.clone()), (1, vec!["Best Boy/attachments/2037-12/a.png".to_string()]), "notes and their images outlive the board");
        assert!(!h.iter().any(|i| i.id == "undo"));
    }
}
