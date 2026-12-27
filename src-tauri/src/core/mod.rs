pub mod accounts;
pub mod desk;
pub mod drafts;
pub mod engine_cli;
pub mod history;
pub mod index;
pub mod jobs;
pub mod mail;
pub mod notes;
pub mod paths;
pub mod proc;
pub mod secret;
pub mod sources;
pub mod stamp;
pub mod store;
pub mod team;
pub mod codex;

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Fail(pub String);

pub type Res<T> = Result<T, Fail>;

impl<T: std::fmt::Display> From<T> for Fail {
    fn from(reason: T) -> Self {
        Fail(reason.to_string())
    }
}

impl std::ops::Deref for Fail {
    type Target = str;
    fn deref(&self) -> &str {
        &self.0
    }
}
