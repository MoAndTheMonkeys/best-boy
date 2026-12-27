use std::collections::HashMap;

#[cfg(windows)]
pub fn dataless(meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    meta.file_attributes() & (0x1000 | 0x40000 | 0x400000) != 0
}

#[cfg(target_os = "macos")]
pub fn dataless(meta: &std::fs::Metadata) -> bool {
    use std::os::macos::fs::MetadataExt;
    meta.st_flags() & 0x4000_0000 != 0
}

#[cfg(target_os = "linux")]
pub fn dataless(_: &std::fs::Metadata) -> bool {
    false
}

pub fn front_matter(text: &str) -> HashMap<String, Vec<String>> {
    let mut out = HashMap::new();
    let Some(rest) = text.strip_prefix("---\n") else { return out };
    let Some(end) = rest.find("\n---") else { return out };
    for line in rest[..end].lines() {
        let Some((k, v)) = line.split_once(':') else { continue };
        if k.starts_with(' ') || k.is_empty() {
            continue;
        }
        let v = v.trim();
        let values = if let Some(inner) = v.strip_prefix('[').and_then(|x| x.strip_suffix(']')) {
            serde_json::from_str::<Vec<String>>(&format!("[{inner}]")).unwrap_or_else(|_| inner.split(',').map(|s| unquote(s.trim())).filter(|s| !s.is_empty()).collect())
        } else if v.is_empty() {
            vec![]
        } else {
            vec![unquote(v)]
        };
        out.insert(k.trim().to_string(), values);
    }
    out
}

fn unquote(s: &str) -> String {
    serde_json::from_str::<String>(s).unwrap_or_else(|_| s.trim_matches('"').to_string())
}

pub fn unlink(s: &str) -> String {
    s.trim().trim_start_matches("[[").trim_end_matches("]]").split('|').next().unwrap_or_default().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_header_of_a_note() {
        let fm = front_matter("---\ntags: [\"garden\", \"spring\"]\nname: \"حديقة\"\nempty: \"\"\nproject: \"[[Harbour|H]]\"\nfirst: 2027-03-01 19:29\n---\n# x");
        assert_eq!(fm["tags"], ["garden", "spring"]);
        assert_eq!(fm["name"], ["حديقة"]);
        assert_eq!(unlink(&fm["project"][0]), "Harbour");
        assert_eq!(fm["first"], ["2027-03-01 19:29"]);
        assert!(front_matter("no header").is_empty());
    }
}
