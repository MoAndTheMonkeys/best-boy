use super::{Res, drafts, proc, store};
use rusqlite::Connection;
use std::{process::Command, time::Duration};

pub struct Secret {
    service: &'static str,
    account: String,
}

fn quoted(text: &str) -> Res<String> {
    if text.is_empty() || text.chars().any(|c| c.is_control()) {
        return Err("This password has a character that cannot be saved".into());
    }
    Ok(format!("\"{}\"", text.replace('\\', "\\\\").replace('"', "\\\"")))
}

fn keychain(command: &str) -> Res<proc::Output> {
    if cfg!(windows) {
        return Err("Saving a sign-in works in the Mac app only for now".into());
    }
    let mut security = Command::new("/usr/bin/security");
    security.arg("-i");
    proc::run(security, Some(&format!("{command}\n")), Duration::from_secs(6))
}

impl Secret {
    pub fn new(service: &'static str, account: &str) -> Self {
        Secret { service, account: account.into() }
    }

    fn dry_key(&self) -> String {
        format!("dry.{}.{}", self.service, self.account)
    }

    fn named(&self) -> Res<String> {
        Ok(format!("-s {} -a {}", quoted(self.service)?, quoted(&self.account)?))
    }

    pub fn save(&self, db: &Connection, value: &str) -> Res<()> {
        let value_quoted = quoted(value)?;
        if drafts::dry() {
            return store::set(db, &self.dry_key(), value);
        }
        if !keychain(&format!("add-generic-password -U {} -w {value_quoted}", self.named()?))?.ok {
            return Err("The sign-in was not saved. Check the login keychain.".into());
        }
        Ok(())
    }

    pub fn read(&self, db: &Connection) -> Res<String> {
        let found = if drafts::dry() {
            store::get(db, &self.dry_key()).unwrap_or_default()
        } else {
            keychain(&format!("find-generic-password {} -w", self.named()?))?.stdout.trim_end_matches('\n').to_owned()
        };
        if found.is_empty() {
            return Err("The saved sign-in is missing from the login keychain. Connect again from Sources.".into());
        }
        Ok(found)
    }

    pub fn forget(&self, db: &Connection) -> Res<()> {
        if drafts::dry() {
            return store::set(db, &self.dry_key(), "");
        }
        keychain(&format!("delete-generic-password {}", self.named()?)).map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_password_cannot_add_a_second_command() {
        assert_eq!(quoted("a b\"c\\d").unwrap(), "\"a b\\\"c\\\\d\"");
        assert!(quoted("a\ndelete-keychain").is_err());
        assert!(quoted("").is_err());
    }
}
