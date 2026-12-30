//! Keeps a copy of a file from just before an approved change, so one click brings it back.
use serde_json::{Value, json};
use std::{fs, path::Path, time::{SystemTime, UNIX_EPOCH}};

const LARGEST: u64 = 5 * 1024 * 1024;
const KEEP: usize = 50;

/// Returns a key for `restore`, or `None` when this isn't a file change Buddy can take back.
pub fn keep(ask: &Value) -> Option<String> {
    if !matches!(ask["tool"].as_str()?, "Edit" | "MultiEdit" | "Write" | "NotebookEdit") || ask["risk"]["level"] == "high" {
        return None;
    }
    let path = ask["input"]["file_path"].as_str().or(ask["input"]["notebook_path"].as_str())?;
    if !Path::new(path).is_absolute() || fs::metadata(path).is_ok_and(|m| m.len() > LARGEST) {
        return None;
    }
    let root = buddy_core::data_dir().join("undo");
    let key = format!("{:020}-{}", SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_millis(), ask["id"]);
    let dir = root.join(&key);
    fs::create_dir_all(&dir).ok()?;
    let existed = Path::new(path).exists();
    if existed {
        fs::copy(path, dir.join("before")).ok()?;
    }
    fs::write(dir.join("about.json"), json!({"path": path, "existed": existed}).to_string()).ok()?;
    let mut old: Vec<_> = fs::read_dir(&root).ok()?.flatten().map(|e| e.path()).collect();
    old.sort();
    for dir in old.iter().rev().skip(KEEP) {
        let _ = fs::remove_dir_all(dir);
    }
    Some(key)
}

/// Puts the old version back. What was there until now is kept next to it as `after`.
pub fn restore(key: &str) -> Result<(), String> {
    if key.is_empty() || !key.chars().all(|c| c.is_ascii_digit() || c == '-') {
        return Err("Unknown change".into());
    }
    let dir = buddy_core::data_dir().join("undo").join(key);
    let say = |e: std::io::Error| format!("Couldn't undo: {e}");
    let about: Value = serde_json::from_slice(&fs::read(dir.join("about.json")).map_err(say)?).map_err(|e| e.to_string())?;
    let path = Path::new(about["path"].as_str().ok_or("Unknown change")?);
    if path.exists() {
        fs::copy(path, dir.join("after")).map_err(say)?;
    }
    if about["existed"] == true {
        fs::copy(dir.join("before"), path).map_err(say)?;
    } else if path.exists() {
        fs::remove_file(path).map_err(say)?;
    }
    Ok(())
}
