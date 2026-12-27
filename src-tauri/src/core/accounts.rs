use super::{
    Res, codex, drafts,
    engine_cli::ChatModel,
    sources, store,
};
use serde_json::{Value, json};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Provider {
    Codex,
    Claude,
}

impl Provider {
    fn parse(id: &str) -> Res<Self> {
        match id {
            "codex" => Ok(Self::Codex),
            "engine" => Ok(Self::Claude),
            _ => Err("Unknown provider".into()),
        }
    }

    fn for_model(model: &str) -> Res<Self> {
        Ok(match ChatModel::parse(model)? {
            ChatModel::Astra => Self::Codex,
            _ => Self::Claude,
        })
    }

    fn id(self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "engine",
        }
    }

    fn probe(self) -> Res<sources::Source> {
        let db = store::open()?;
        if drafts::dry() {
            return sources::list(&db)
                .into_iter()
                .find(|s| s.id == self.id())
                .ok_or("No account fixture".into());
        }
        let status = match self {
            Self::Codex => sources::probe_codex(),
            Self::Claude => sources::probe_engine(),
        };
        sources::save(&db, &status);
        Ok(status)
    }
}

pub fn check(id: &str) -> Res<Value> {
    let provider = Provider::parse(id)?;
    let status = provider.probe()?;
    let connected = status.state == "ok";
    let summary = if connected && provider == Provider::Codex && !drafts::dry() {
        codex::limits_status()
    } else {
        status.summary
    };
    Ok(json!({"summary":summary,"need":status.need}))
}

pub fn backup_needed(primary: &str, backup: &str) -> Res<bool> {
    let a = Provider::for_model(primary)?;
    let b = Provider::for_model(backup)?;
    if a == b || backup.is_empty() {
        return Err("Choose a backup with a different provider".into());
    }
    if a.probe()?.state == "ok" {
        return Ok(false);
    }
    if b.probe()?.state != "ok" {
        return Err("Neither provider is connected. Check AI settings.".into());
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_backup_needs_another_provider() {
        assert!(check("invalid").is_err());
        assert!(backup_needed("sonnet", "opus").is_err());
        assert!(backup_needed("sonnet", "").is_err());
    }
}
