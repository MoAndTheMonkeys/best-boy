use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use super::{Res, desk};

pub const IDENTIFIER: &str = "com.moandthemonkeys.bestboy";

pub fn home() -> PathBuf {
    PathBuf::from(std::env::var(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default())
}

pub fn data_dir() -> PathBuf {
    let dir = std::env::var_os("BEST_BOY_DATA_DIR").map(PathBuf::from).unwrap_or_else(|| {
        if cfg!(windows) {
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| home().join("AppData/Local")).join(IDENTIFIER)
        } else {
            home().join("Library/Application Support").join(IDENTIFIER)
        }
    });
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn default_workspace() -> PathBuf {
    home().join("Documents").join("Best Boy")
}

#[derive(serde::Serialize, serde::Deserialize, Default)]
struct Config {
    #[serde(default)]
    workspace: Option<String>,
    #[serde(default)]
    device: Option<String>,
}

fn config() -> Config {
    std::fs::read_to_string(data_dir().join("config.json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn save(config: &Config) -> Res<()> {
    Ok(std::fs::write(data_dir().join("config.json"), serde_json::to_string_pretty(config)?)?)
}

pub fn device() -> &'static str {
    static DEVICE: OnceLock<String> = OnceLock::new();
    DEVICE.get_or_init(|| {
        if cfg!(test) {
            return "test1".into();
        }
        let known = config();
        if let Some(id) = known.device.as_ref().filter(|id| desk::is_device(id)) {
            return id.clone();
        }
        let kind = if cfg!(windows) { "pc" } else { "mac" };
        let seed = (std::time::SystemTime::now(), std::process::id(), home());
        let id = format!("{kind}{:08x}", super::stamp::digest(&seed) as u32);
        let _ = save(&Config { device: Some(id.clone()), ..known });
        id
    })
}

pub fn workspace() -> Option<PathBuf> {
    config().workspace.map(PathBuf::from)
}

pub fn chosen_workspace() -> Res<PathBuf> {
    Ok(workspace().ok_or("Choose a workspace folder first: open Best Boy once and pick it")?)
}

pub fn set_workspace(folder: &Path) -> Res<()> {
    if !folder.is_absolute() {
        return Err("Give the full path of the workspace folder".into());
    }
    desk::begin(folder)?;
    let _ = device();
    save(&Config { workspace: Some(folder.to_string_lossy().to_string()), ..config() })
}

pub fn inside(workspace: &Path, rel: &str) -> Res<PathBuf> {
    let p = Path::new(rel);
    let joined = if p.is_absolute() { p.to_path_buf() } else { workspace.join(p) };
    let mut out = PathBuf::new();
    for c in joined.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            other => out.push(other),
        }
    }
    if !out.starts_with(workspace) {
        return Err(format!("{rel} is outside the workspace").into());
    }
    if let (Ok(real), Ok(root)) = (out.canonicalize(), workspace.canonicalize())
        && !real.starts_with(&root)
    {
        return Err(format!("{rel} leads outside the workspace").into());
    }
    Ok(out)
}

pub fn no_links(workspace: &Path, path: &Path) -> Res<()> {
    let rel = path.strip_prefix(workspace).map_err(|_| format!("{} is outside the workspace", path.display()))?;
    let mut at = workspace.to_path_buf();
    for part in rel.components() {
        at.push(part);
        if std::fs::symlink_metadata(&at).is_ok_and(|m| m.is_symlink()) {
            return Err(format!("{} is a link to another place, so Best Boy does not write there", at.display()).into());
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_inside_the_workspace() {
        let root = std::env::temp_dir().join(format!("inside-{}", std::process::id()));
        std::fs::create_dir_all(root.join("a")).unwrap();
        assert!(inside(&root, "a/b.md").is_ok());
        assert!(inside(&root, "a/../../b.md").is_err());
        assert!(inside(&root, "/etc/hosts").is_err());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc", root.join("out")).unwrap();
            assert!(inside(&root, "out/hosts").is_err());
        }
        std::fs::remove_dir_all(&root).unwrap();
    }
}
