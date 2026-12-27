use super::secret::Secret;
use super::{Res, drafts, proc, store};
use rusqlite::Connection;
use serde_json::{Value, json};
use std::{process::Command, time::Duration};

const ADDRESS: &str = "team.address";
const SERVICE: &str = "Best Boy Team";
const ALLOWED: &[&str] = &["me", "snapshot", "seenAs", "share", "takeBack", "addNote", "editCard"];
const UNCONNECTED: &str = "Not connected to a team. Open Sources, then Connectors.";

fn plain(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn address(text: &str, local: bool) -> Res<String> {
    let host = text
        .strip_prefix("https://")
        .or_else(|| text.strip_prefix("http://").filter(|host| local && host.starts_with("127.0.0.1:")));
    match host {
        Some(host) if !host.is_empty() && host.bytes().all(|b| b.is_ascii_alphanumeric() || b".-:".contains(&b)) => Ok(text.to_owned()),
        _ => Err("Copy the whole code from the team page: it starts with https://".into()),
    }
}

fn parts(code: &str, local: bool) -> Res<(String, String)> {
    let (site, secret) = code.trim().split_once("/#pair=").unwrap_or_default();
    let site = address(site, local)?;
    if !plain(secret) {
        return Err("This code is not complete. Copy it again from the team page.".into());
    }
    Ok((site, secret.to_owned()))
}

fn secret() -> Secret {
    Secret::new(SERVICE, "team")
}

fn request(site: &str, path: &str, credential: Option<&str>, body: &Value) -> (Command, String) {
    let mut config = format!("data = {}\n", json!(body.to_string()));
    if let Some(credential) = credential {
        config += &format!("header = \"Authorization: Bearer {credential}\"\n");
    }
    let mut command = Command::new("/usr/bin/curl");
    command.args(["-q", "--silent", "--compressed", "--max-time", "15", "--max-filesize", "33554432"]);
    command.args(["--proto", "=https,http", "--header", "Content-Type: application/json"]);
    command.args(["--write-out", "\n%{http_code}", "--config", "-"]);
    command.arg(format!("{site}/api/{path}"));
    (command, config)
}

fn post(site: &str, path: &str, credential: Option<&str>, body: &Value) -> Res<Value> {
    let (command, config) = request(site, path, credential, body);
    let answer = proc::run(command, Some(&config), Duration::from_secs(18))?;
    if !answer.ok {
        return Err("The team page did not answer. Check the internet connection.".into());
    }
    read(&answer.stdout)
}

fn read(answer: &str) -> Res<Value> {
    let (body, status) = answer.rsplit_once('\n').unwrap_or_default();
    let value: Value = serde_json::from_str(body).map_err(|_| "The team page gave an answer this app cannot read")?;
    if status != "200" {
        return Err(value["error"].as_str().unwrap_or("The team page refused").into());
    }
    Ok(value)
}

pub fn state(db: &Connection) -> Value {
    json!(store::get(db, ADDRESS).filter(|site| !site.is_empty()))
}

pub fn connect(db: &Connection, code: &str) -> Res<Value> {
    let (site, pairing) = parts(code, drafts::dry())?;
    let paired = post(&site, "device", None, &json!({ "code": pairing }))?;
    let key = paired["token"].as_str().filter(|key| plain(key)).ok_or("The team page gave an unusable key")?;
    secret().save(db, key)?;
    store::set(db, ADDRESS, &site)?;
    Ok(state(db))
}

pub fn leave(db: &Connection) -> Res<Value> {
    secret().forget(db)?;
    store::set(db, ADDRESS, "")?;
    Ok(state(db))
}

pub fn call(db: &Connection, command: &str, args: &Value) -> Res<Value> {
    if !ALLOWED.contains(&command) || !args.is_object() {
        return Err(format!("No team command {command}").into());
    }
    let site = store::get(db, ADDRESS).filter(|site| !site.is_empty()).ok_or(UNCONNECTED)?;
    let answer = post(&site, "command", Some(&secret().read(db)?), &json!({ "command": command, "args": args }));
    if matches!(command, "share" | "takeBack" | "addNote" | "editCard") {
        let subject = json!({ "team": args["teamId"], "card": args["card"]["origin"].as_str().or(args["cardId"].as_str()) });
        store::audit(db, "me", &format!("team.{command}"), &subject, if answer.is_ok() { "ok" } else { "failed" }, &[]);
    }
    answer
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_connection_code_names_a_secure_site_and_nothing_else() {
        let good = parts(" https://team.studio.example/#pair=ABCD-EFGH ", false).unwrap();
        assert_eq!(good, ("https://team.studio.example".into(), "ABCD-EFGH".into()));
        assert!(parts("http://127.0.0.1:3000/#pair=ABCD", true).is_ok());
        for bad in [
            "ABCD-EFGH",
            "http://team.studio.example/#pair=ABCD",
            "http://127.0.0.1:3000/#pair=ABCD",
            "https:///#pair=ABCD",
            "https://user@team.example/#pair=ABCD",
            "https://team.example/path/#pair=ABCD",
            "https://team.example/#pair=",
            "https://team.example/#pair=A\nurl",
            "https://team.example\" -o x/#pair=ABCD",
        ] {
            assert!(parts(bad, false).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_key_and_the_card_stay_out_of_the_process_list_and_text_cannot_add_options() {
        let body = json!({ "text": "line\nurl = \"https://invalid.example\"" });
        let (command, config) = request("https://team.example", "command", Some("dummy_key"), &body);
        let shown = format!("{command:?}");
        assert!(!shown.contains("dummy_key") && !shown.contains("invalid.example"));
        assert_eq!(config.lines().count(), 2);
    }

    #[test]
    fn a_refusal_is_told_in_the_servers_words() {
        assert_eq!(read("{\"id\":\"1\"}\n200").unwrap()["id"], "1");
        assert_eq!(&*read("{\"error\":\"Connect this computer again\"}\n401").unwrap_err(), "Connect this computer again");
        assert!(read("<html>\n200").is_err());
        assert!(read("").is_err());
    }

    #[test]
    fn only_the_sharing_commands_leave_this_computer() {
        let db = Connection::open_in_memory().unwrap();
        for command in ["remove", "invite", "newTeam", "join", "park", ""] {
            assert!(call(&db, command, &json!({})).unwrap_err().starts_with("No team command"));
        }
    }
}
