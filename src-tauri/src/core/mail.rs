use chrono::{DateTime, Duration, Local, Utc};
use mail_parser::{AddressList, MessageParser};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration as Wait;

use super::drafts::{dry, percent_encode};
use super::secret::Secret;
use super::{Res, index, store};

const ACCOUNTS: &str = "mail.accounts";
const SERVICE: &str = "Best Boy Mail";
const FIRST_DAYS: i64 = 14;
const FIRST_MESSAGES: usize = 600;
const MESSAGE_BYTES: usize = 256 * 1024;
const BODY_CHARS: usize = 20_000;
const AT_ONCE: usize = 25;
const PATIENCE: Wait = Wait::from_secs(20);

const SCHEMA: &str = "
create table if not exists messages (
  id text not null, account text not null, folder text not null, uid integer not null, at integer not null,
  sender text not null, sender_name text not null, recipients text not null, cc text not null,
  subject text not null, body text not null, files text not null, mine integer not null,
  primary key (account, id)
);
create index if not exists messages_at on messages(at);
create virtual table if not exists words using fts5(subject, people, body, tokenize = 'unicode61 remove_diacritics 2');
create table if not exists folders (account text not null, name text not null, validity integer not null, last_uid integer not null, primary key (account, name));
create table if not exists syncs (account text primary key, at text not null, error text);
";

const KNOWN: &[(&str, &str)] = &[
    ("gmail.com", "imap.gmail.com"),
    ("googlemail.com", "imap.gmail.com"),
    ("icloud.com", "imap.mail.me.com"),
    ("me.com", "imap.mail.me.com"),
    ("mac.com", "imap.mail.me.com"),
    ("fastmail.com", "imap.fastmail.com"),
    ("yahoo.com", "imap.mail.yahoo.com"),
];

const MICROSOFT: &[&str] = &["outlook.com", "hotmail.com", "live.com", "msn.com"];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Account {
    pub address: String,
    pub host: String,
    pub port: u16,
}

#[derive(Serialize, Clone, Debug)]
pub struct Message {
    pub id: String,
    pub at: String,
    pub from: String,
    pub email: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub subject: String,
    pub text: String,
    pub files: Vec<String>,
    pub mine: bool,
}

impl Message {
    pub fn writer(&self) -> String {
        if self.mine {
            "You".into()
        } else if self.from == self.email || self.email.is_empty() {
            self.from.clone()
        } else {
            format!("{} <{}>", self.from, self.email)
        }
    }
}

pub fn open_at(path: &std::path::Path) -> Res<Connection> {
    let (db, version) = store::connect(path)?;
    if version < 1 {
        db.execute_batch(SCHEMA)?;
        db.pragma_update(None, "user_version", 1)?;
    }
    Ok(db)
}

pub fn open_store() -> Res<Connection> {
    open_at(&super::paths::data_dir().join("mail.db"))
}

pub fn accounts(state: &Connection) -> Vec<Account> {
    store::get(state, ACCOUNTS).and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn secret(account: &Account) -> Secret {
    Secret::new(SERVICE, &account.address)
}

pub fn account_for(address: &str, server: &str, local: bool) -> Res<Account> {
    let address = address.trim().to_lowercase();
    let domain = address.split_once('@').map(|(_, d)| d).filter(|d| d.contains('.')).ok_or("Type your whole email address")?;
    let server = server.trim();
    if server.is_empty() {
        if MICROSOFT.contains(&domain) {
            return Err("Microsoft no longer lets apps sign in with a password. Outlook and Hotmail come in a later version.".into());
        }
        let host = KNOWN.iter().find(|(d, _)| *d == domain).map(|(_, host)| *host);
        let host = host.ok_or("Best Boy does not know this mail service. Type its IMAP server name, for example imap.example.com.")?;
        return Ok(Account { address, host: host.into(), port: 993 });
    }
    let (host, port) = match server.split_once(':') {
        Some((host, port)) => (host, port.parse().map_err(|_| "The port after the server name is a number")?),
        None => (server, 993),
    };
    let plain = host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
    if !plain || host.is_empty() || (host == "127.0.0.1" && !local) {
        return Err("The server is a name such as imap.example.com".into());
    }
    Ok(Account { address, host: host.to_lowercase(), port })
}

trait Pipe: Read + Write + Send {}
impl<T: Read + Write + Send> Pipe for T {}
type Session = imap::Session<Box<dyn Pipe>>;

fn reach(account: &Account) -> Res<Box<dyn Pipe>> {
    let unreachable = |e: std::io::Error| format!("{} does not answer: {e}", account.host);
    let mut last = None;
    for address in (account.host.as_str(), account.port).to_socket_addrs().map_err(unreachable)? {
        match TcpStream::connect_timeout(&address, PATIENCE) {
            Ok(stream) => {
                stream.set_read_timeout(Some(PATIENCE))?;
                stream.set_write_timeout(Some(PATIENCE))?;
                if account.host == "127.0.0.1" && dry() {
                    return Ok(Box::new(stream));
                }
                let safe = native_tls::TlsConnector::new()?.connect(&account.host, stream);
                return Ok(Box::new(safe.map_err(|e| format!("{} has no safe connection: {e}", account.host))?));
            }
            Err(e) => last = Some(e),
        }
    }
    Err(last.map_or_else(|| format!("{} does not answer", account.host), unreachable).into())
}

fn sign_in(account: &Account, password: &str) -> Res<Session> {
    let mut client = imap::Client::new(reach(account)?);
    client.read_greeting()?;
    client.login(&account.address, password).map_err(|(e, _)| match e {
        imap::Error::No(_) | imap::Error::Bad(_) => {
            let google = if account.host == "imap.gmail.com" { " Gmail needs an app password, not your normal one." } else { "" };
            format!("{} refused this address and password.{google}", account.host).into()
        }
        other => format!("Could not sign in: {other}").into(),
    })
}

pub fn connect(state: &Connection, address: &str, password: &str, server: &str) -> Res<Account> {
    let account = account_for(address, server, dry())?;
    let password = if account.host == "imap.gmail.com" { password.replace(' ', "") } else { password.to_string() };
    let mut session = sign_in(&account, &password)?;
    session.examine(INBOX)?;
    let _ = session.logout();
    secret(&account).save(state, &password)?;
    let mut all = accounts(state);
    all.retain(|a| a.address != account.address);
    all.push(account.clone());
    store::set(state, ACCOUNTS, &serde_json::to_string(&all)?)?;
    Ok(account)
}

pub fn disconnect(state: &Connection, address: &str) -> Res<()> {
    let mut all = accounts(state);
    let Some(at) = all.iter().position(|a| a.address == address) else {
        return Err("This mailbox is not connected".into());
    };
    let gone = all.remove(at);
    store::set(state, ACCOUNTS, &serde_json::to_string(&all)?)?;
    let db = open_store()?;
    db.execute("delete from words where rowid in (select rowid from messages where account = ?1)", [&gone.address])?;
    for table in ["messages", "folders", "syncs"] {
        db.execute(&format!("delete from {table} where account = ?1"), [&gone.address])?;
    }
    secret(&gone).forget(state)
}

fn sent_folder(session: &mut Session) -> Option<String> {
    let names = session.list(None, Some("*")).ok()?;
    names
        .iter()
        .find(|n| n.attributes().iter().any(|a| format!("{a:?}").contains("Sent")))
        .or_else(|| names.iter().find(|n| matches!(n.name(), "Sent" | "Sent Messages" | "Sent Items")))
        .map(|n| n.name().to_string())
}

fn people(list: Option<AddressList>) -> Vec<(String, String)> {
    let Some(list) = list else { return vec![] };
    list.mailboxes()
        .filter_map(|a| {
            let email = a.address()?.trim().to_lowercase();
            let name = a.name().map(str::trim).filter(|n| !n.is_empty()).unwrap_or(&email).to_string();
            Some((name, email))
        })
        .collect()
}

fn shown(people: &[(String, String)]) -> Vec<String> {
    people.iter().map(|(name, email)| if name == email { email.clone() } else { format!("{name} <{email}>") }).collect()
}

struct Raw<'a> {
    folder: &'a str,
    uid: u32,
    at: DateTime<Utc>,
    bytes: &'a [u8],
}

fn keep(db: &Connection, account: &str, raw: &Raw) -> Res<bool> {
    let Some(m) = MessageParser::default().parse(raw.bytes) else { return Ok(false) };
    let id = m.message_id().map(String::from).unwrap_or_else(|| format!("{}.{}.{account}", raw.folder.replace(' ', "-"), raw.uid));
    let (sender_name, sender) = people(m.from()).into_iter().next().unwrap_or_default();
    let (to, cc) = (people(m.to()), people(m.cc()));
    let body: String = m.body_text(0).unwrap_or_default().trim().chars().take(BODY_CHARS + 1).collect();
    let files: Vec<String> = m.attachments().filter_map(|a| a.attachment_name().map(String::from)).collect();
    let subject = m.subject().unwrap_or_default().trim().to_string();
    let known: Option<i64> = db.query_row("select rowid from messages where account = ?1 and id = ?2", params![account, id], |r| r.get(0)).optional()?;
    if known.is_some() {
        return Ok(false);
    }
    db.execute(
        "insert into messages(id, account, folder, uid, at, sender, sender_name, recipients, cc, subject, body, files, mine) values(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
        params![
            id, account, raw.folder, raw.uid, raw.at.timestamp(), sender, sender_name,
            serde_json::to_string(&shown(&to))?, serde_json::to_string(&shown(&cc))?, subject, body,
            serde_json::to_string(&files)?, (raw.folder != INBOX) as i64
        ],
    )?;
    let who = [vec![format!("{sender_name} {sender}")], shown(&to), shown(&cc)].concat().join(" ");
    db.execute("insert into words(rowid, subject, people, body) values(?1, ?2, ?3, ?4)", params![db.last_insert_rowid(), subject, who, body])?;
    Ok(true)
}

fn read_folder(db: &Connection, session: &mut Session, account: &str, folder: &str) -> Res<usize> {
    let mailbox = session.examine(folder)?;
    let validity = mailbox.uid_validity.unwrap_or(0) as i64;
    let last: Option<i64> = db
        .query_row("select last_uid from folders where account = ?1 and name = ?2 and validity = ?3", params![account, folder, validity], |r| r.get(0))
        .optional()?;
    let query = match last {
        Some(uid) => format!("UID {}:*", uid + 1),
        None => format!("SINCE {}", (Local::now() - Duration::days(FIRST_DAYS)).format("%d-%b-%Y")),
    };
    let mut uids: Vec<u32> = session.uid_search(query)?.into_iter().filter(|uid| last.is_none_or(|l| *uid as i64 > l)).collect();
    uids.sort_unstable();
    if last.is_none() && uids.len() > FIRST_MESSAGES {
        uids.drain(..uids.len() - FIRST_MESSAGES);
    }
    let note = |uid: i64| -> Res<()> {
        db.execute(
            "insert into folders(account, name, validity, last_uid) values(?1, ?2, ?3, ?4) on conflict(account, name) do update set validity = ?3, last_uid = ?4",
            params![account, folder, validity, uid],
        )?;
        Ok(())
    };
    if uids.is_empty() && last.is_none() {
        note(mailbox.uid_next.map_or(0, |next| next as i64 - 1))?;
    }
    let mut fresh = 0;
    for some in uids.chunks(AT_ONCE) {
        let set = some.iter().map(u32::to_string).collect::<Vec<_>>().join(",");
        let got = session.uid_fetch(set, format!("(UID INTERNALDATE BODY.PEEK[]<0.{MESSAGE_BYTES}>)"))?;
        let tx = db.unchecked_transaction()?;
        for item in got.iter() {
            let (Some(uid), Some(bytes)) = (item.uid, item.body()) else { continue };
            let at = item.internal_date().map(|t| t.with_timezone(&Utc)).unwrap_or_else(Utc::now);
            fresh += keep(db, account, &Raw { folder, uid, at, bytes })? as usize;
        }
        note(*some.last().unwrap() as i64)?;
        tx.commit()?;
    }
    Ok(fresh)
}

fn sync_one(state: &Connection, db: &Connection, account: &Account) -> Res<usize> {
    let mut session = sign_in(account, &secret(account).read(state)?)?;
    let mut fresh = 0;
    if let Some(sent) = sent_folder(&mut session) {
        fresh += read_folder(db, &mut session, &account.address, &sent)?;
    }
    fresh += read_folder(db, &mut session, &account.address, INBOX)?;
    let _ = session.logout();
    Ok(fresh)
}

pub fn sync(state: &Connection) -> Res<String> {
    let all = accounts(state);
    if all.is_empty() {
        return Ok("No mailbox is connected".into());
    }
    let db = open_store()?;
    let mut fresh = 0;
    let mut failed = vec![];
    for account in &all {
        let result = sync_one(state, &db, account);
        db.execute(
            "insert into syncs(account, at, error) values(?1, ?2, ?3) on conflict(account) do update set at = case when ?3 is null then ?2 else at end, error = ?3",
            params![account.address, store::now(), result.as_ref().err().map(|e| e.0.clone())],
        )?;
        match result {
            Ok(n) => fresh += n,
            Err(e) => failed.push(format!("{}: {}", account.address, e.0)),
        }
    }
    if failed.is_empty() { Ok(format!("{fresh} new messages")) } else { Err(failed.join("; ").into()) }
}

const INBOX: &str = "INBOX";
const COLUMNS: &str = "m.id, m.at, m.sender_name, m.sender, m.recipients, m.cc, m.subject, m.body, m.files, m.mine";

fn marked(text: String) -> String {
    let Some((end, _)) = text.char_indices().nth(BODY_CHARS) else { return text };
    format!("{}\n\n[Cut here: Best Boy keeps the first 20,000 characters of a message. Open it in your mail app for the rest.]", &text[..end])
}

fn message(r: &rusqlite::Row) -> rusqlite::Result<Message> {
    let list = |text: String| serde_json::from_str(&text).unwrap_or_default();
    Ok(Message {
        id: r.get(0)?,
        at: store::local_minute_of(r.get(1)?),
        from: r.get(2)?,
        email: r.get(3)?,
        to: list(r.get(4)?),
        cc: list(r.get(5)?),
        subject: r.get(6)?,
        text: marked(r.get(7)?),
        files: list(r.get(8)?),
        mine: r.get::<_, i64>(9)? == 1,
    })
}

fn brief(m: &Message) -> Value {
    json!({ "id": m.id, "at": m.at, "from": m.writer(), "to": m.to, "subject": m.subject, "start": store::truncate(&m.text, 400), "whole": m.text.chars().count() <= 400, "files": m.files, "mine": m.mine })
}

pub fn recent(db: &Connection, since: i64, limit: i64, offset: i64) -> Res<Value> {
    let sql = format!("select {COLUMNS} from messages m where m.at >= ?1 order by m.at, m.id limit ?2 offset ?3");
    let mut found = store::rows(db, &sql, params![since, limit + 1, offset], message)?;
    let more = found.len() as i64 > limit;
    found.truncate(limit as usize);
    Ok(json!({ "messages": found.iter().map(brief).collect::<Vec<_>>(), "more": more, "nextOffset": more.then_some(offset + limit) }))
}

pub fn find(db: &Connection, query: &str, limit: i64) -> Res<Value> {
    let words = index::fts_query(query);
    if words.is_empty() {
        return Ok(json!({ "messages": [] }));
    }
    let sql = format!("select {COLUMNS} from words join messages m on m.rowid = words.rowid where words match ?1 order by bm25(words, 4.0, 3.0, 1.0) limit ?2");
    let found = store::rows(db, &sql, params![words, limit], message)?;
    Ok(json!({ "messages": found.iter().map(brief).collect::<Vec<_>>() }))
}

pub fn read(db: &Connection, id: &str) -> Res<Message> {
    db.query_row(&format!("select {COLUMNS} from messages m where m.id = ?1 limit 1"), [id], message)
        .optional()?
        .ok_or_else(|| format!("No message {id}. Use an id from mail_recent or mail_find.").into())
}

pub fn newer_than(db: &Connection, since: i64) -> bool {
    db.query_row("select exists(select 1 from messages where at > ?1 and mine = 0)", [since], |r| r.get(0)).unwrap_or(false)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Person {
    pub name: String,
    pub email: String,
    pub messages: i64,
    pub last: String,
}

pub fn contacts(db: &Connection, query: &str, limit: usize) -> Res<Vec<Person>> {
    let rows = store::rows(db, "select sender_name, sender, at from messages where mine = 0 and sender != '' order by at", [], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))
    })?;
    let mut people: BTreeMap<String, Person> = BTreeMap::new();
    for (name, email, at) in rows {
        let person = people.entry(email.clone()).or_insert_with(|| Person { name: name.clone(), email, messages: 0, last: String::new() });
        person.name = name;
        person.messages += 1;
        person.last = store::local_minute_of(at);
    }
    let q = query.trim().to_lowercase();
    let mut found: Vec<Person> = people.into_values().filter(|p| p.name.to_lowercase().contains(&q) || p.email.contains(&q)).collect();
    found.sort_by(|a, b| b.messages.cmp(&a.messages).then_with(|| a.name.cmp(&b.name)));
    found.truncate(limit);
    Ok(found)
}

pub fn address_of(db: &Connection, id: &str) -> Res<String> {
    let account: Option<String> = db.query_row("select account from messages where id = ?1", [id], |r| r.get(0)).optional()?;
    let account = account.ok_or("This message is no longer in Best Boy")?;
    if KNOWN.iter().any(|(d, host)| *host == "imap.gmail.com" && account.ends_with(&format!("@{d}"))) {
        return Ok(format!("https://mail.google.com/mail/?authuser={}#search/rfc822msgid%3A{}", percent_encode(&account), percent_encode(id)));
    }
    Ok(format!("message://%3C{}%3E", percent_encode(id)))
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Mailbox {
    pub address: String,
    pub messages: i64,
    pub first: Option<String>,
    pub newest: Option<String>,
    pub read_at: Option<String>,
    pub error: Option<String>,
}

pub fn mailboxes(state: &Connection) -> Res<Vec<Mailbox>> {
    let all = accounts(state);
    if all.is_empty() {
        return Ok(vec![]);
    }
    let db = open_store()?;
    all.into_iter()
        .map(|a| {
            let (messages, first, newest): (i64, Option<i64>, Option<i64>) =
                db.query_row("select count(*), min(at), max(at) from messages where account = ?1", [&a.address], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            let sync: Option<(String, Option<String>)> =
                db.query_row("select at, error from syncs where account = ?1", [&a.address], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
            Ok(Mailbox {
                address: a.address,
                messages,
                first: first.map(store::local_minute_of),
                newest: newest.map(store::local_minute_of),
                read_at: sync.as_ref().map(|s| s.0.clone()),
                error: sync.and_then(|s| s.1),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db(name: &str) -> Connection {
        let path = std::env::temp_dir().join(format!("mail-{name}-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        open_at(&path).unwrap()
    }

    fn put(db: &Connection, uid: u32, at: i64, text: &str) -> bool {
        let raw = text.replace('\n', "\r\n");
        keep(db, "rosa@example.com", &Raw { folder: "INBOX", uid, at: DateTime::from_timestamp(at, 0).unwrap(), bytes: raw.as_bytes() }).unwrap()
    }

    const PRIYA: &str = "From: Priya Shah <priya@example.com>\nTo: Rosa <rosa@example.com>\nCc: Ben <ben@example.com>\nSubject: =?utf-8?B?2K3Yr9mK2YLYqQ==?= plan B\nMessage-ID: <p1@example.com>\nContent-Type: text/html; charset=utf-8\n\n<p>Does the price include the <b>pond</b>?</p>";

    #[test]
    fn a_message_is_kept_once_with_its_words_in_any_language() {
        let db = db("keep");
        assert!(put(&db, 1, 1_000, PRIYA));
        assert!(!put(&db, 9, 1_000, PRIYA), "the same message in another folder is one message");
        let m = read(&db, "p1@example.com").unwrap();
        assert_eq!((m.from.as_str(), m.subject.as_str(), m.mine), ("Priya Shah", "حديقة plan B", false));
        assert!(m.text.contains("Does the price include the pond?"));
        assert_eq!(m.cc, ["Ben <ben@example.com>"]);
        for words in ["pond", "حديقة", "priya", "ben@example.com"] {
            assert_eq!(find(&db, words, 5).unwrap()["messages"].as_array().unwrap().len(), 1, "{words}");
        }
        assert!(read(&db, "nope").unwrap_err().contains("mail_recent"));
    }

    #[test]
    fn a_very_long_message_says_that_it_is_cut() {
        let db = db("cut");
        let long = |id: &str, n: usize| format!("From: priya@example.com\nMessage-ID: <{id}@example.com>\nSubject: Long\n\n{}", "pond ".repeat(n));
        put(&db, 1, 1_000, &long("long", 5_000));
        let whole = |id: &str, extra: &str| format!("From: priya@example.com\nMessage-ID: <{id}@example.com>\nSubject: Whole\n\n{}{extra}", "p".repeat(BODY_CHARS));
        put(&db, 3, 1_000, &whole("exact", ""));
        put(&db, 4, 1_000, &whole("over", "q"));
        put(&db, 2, 1_000, &long("short", 50));
        let end = |id: &str| read(&db, id).unwrap().text.ends_with("Open it in your mail app for the rest.]");
        assert_eq!((end("long@example.com"), end("short@example.com")), (true, false));
        assert_eq!((end("exact@example.com"), end("over@example.com")), (false, true), "only a message that lost something is marked");
        assert!(!read(&db, "over@example.com").unwrap().text.contains('q'));
    }

    #[test]
    fn what_the_owner_wrote_is_marked_and_does_not_count_as_new() {
        let db = db("mine");
        put(&db, 1, 1_000, PRIYA);
        keep(&db, "rosa@example.com", &Raw { folder: "Sent", uid: 1, at: DateTime::from_timestamp(3_000, 0).unwrap(), bytes: b"From: rosa@example.com\nTo: priya@example.com\nMessage-ID: <r2@example.com>\nSubject: Re\n\nYes, it does." }).unwrap();
        assert_eq!(read(&db, "r2@example.com").unwrap().writer(), "You");
        assert_eq!(read(&db, "p1@example.com").unwrap().writer(), "Priya Shah <priya@example.com>");
        assert!(newer_than(&db, 500) && !newer_than(&db, 1_500));
        assert_eq!(contacts(&db, "", 9).unwrap().iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Priya Shah"]);
        let page = recent(&db, 0, 1, 0).unwrap();
        assert_eq!((page["more"].clone(), page["nextOffset"].clone()), (json!(true), json!(1)));
        put(&db, 2, 2_000, "From: rosa@example.com\nTo: priya@example.com\nMessage-ID: <r1@example.com>\nSubject: Re\n\nYes, it does.");
        assert!(!read(&db, "r1@example.com").unwrap().mine, "a stranger can write any address in From");
    }

    #[test]
    fn a_message_without_an_id_or_a_body_is_still_kept() {
        let db = db("bare");
        assert!(put(&db, 7, 1_000, "From: x@example.com\n\n"));
        assert_eq!(read(&db, "INBOX.7.rosa@example.com").unwrap().from, "x@example.com");
    }

    #[test]
    fn the_server_is_known_typed_or_refused_with_a_reason() {
        assert_eq!(account_for(" R@Gmail.com ", "", false).unwrap(), Account { address: "r@gmail.com".into(), host: "imap.gmail.com".into(), port: 993 });
        assert_eq!(account_for("a@garden.example", "imap.garden.example:1993", false).unwrap().port, 1993);
        assert!(account_for("0@outlook.com", "", false).unwrap_err().contains("later version"));
        assert!(account_for("a@garden.example", "", false).unwrap_err().contains("IMAP server"));
        for bad in ["rosa", "a@b"] {
            assert!(account_for(bad, "", false).is_err());
        }
        assert!(account_for("a@garden.example", "https://x/", false).is_err());
        assert!(account_for("a@garden.example", "127.0.0.1:1143", false).is_err());
    }

    #[test]
    fn a_message_opens_where_its_owner_reads_mail() {
        let db = db("open");
        put(&db, 1, 1_000, PRIYA);
        assert_eq!(address_of(&db, "p1@example.com").unwrap(), "message://%3Cp1%40example.com%3E");
        db.execute("update messages set account = 'r@gmail.com'", []).unwrap();
        assert!(address_of(&db, "p1@example.com").unwrap().starts_with("https://mail.google.com/mail/?authuser=r%40gmail.com#search/rfc822msgid%3Ap1"));
    }
}
