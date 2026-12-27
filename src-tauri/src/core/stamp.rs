use std::fs::Metadata;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Hash, PartialEq, Clone, Debug)]
pub struct Stamp {
    size: u64,
    written: SystemTime,
    identity: (u64, i64, i64),
}

impl Stamp {
    pub fn of(meta: &Metadata) -> Stamp {
        Stamp { size: meta.len(), written: meta.modified().unwrap_or(UNIX_EPOCH), identity: identity(meta) }
    }
}

#[cfg(unix)]
fn identity(meta: &Metadata) -> (u64, i64, i64) {
    use std::os::unix::fs::MetadataExt;
    (meta.ino(), meta.ctime(), meta.ctime_nsec())
}

#[cfg(windows)]
fn identity(meta: &Metadata) -> (u64, i64, i64) {
    use std::os::windows::fs::MetadataExt;
    (meta.creation_time(), meta.file_attributes().into(), 0)
}

pub fn digest(value: &impl Hash) -> u64 {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    hasher.finish()
}
