//! Commands the user chose to always allow. A rule matches one exact command in one exact
//! folder, and high-risk requests are always asked, whatever the rules say.
use buddy_core::risk::{self, Level};
use serde_json::{Value, json};
use std::fs;

fn file() -> std::path::PathBuf {
    buddy_core::data_dir().join("rules.json")
}

/// A missing or damaged file means no rules, so Buddy asks.
pub fn all() -> Vec<Value> {
    fs::read(file()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn store(rules: &[Value]) -> Result<(), String> {
    fs::create_dir_all(buddy_core::data_dir()).map_err(|e| e.to_string())?;
    fs::write(file(), serde_json::to_vec_pretty(rules).unwrap_or_default()).map_err(|e| e.to_string())
}

fn rule(ask: &Value) -> Option<Value> {
    let tool = ask["tool"].as_str()?;
    let command = ask["input"]["command"].as_str()?;
    let folder = ask["folder"].as_str().filter(|f| !f.is_empty())?;
    let agent = ask["agent"].as_str()?;
    if !matches!(tool, "Bash" | "PowerShell") || risk::check(tool, &ask["input"]).level == Level::High {
        return None;
    }
    Some(json!({"agent": agent, "tool": tool, "command": command, "folder": folder}))
}

pub fn allows(ask: &Value) -> bool {
    rule(ask).is_some_and(|r| all().contains(&r))
}

pub fn add(ask: &Value) -> Result<(), String> {
    let rule = rule(ask).ok_or("Buddy always asks about this one.")?;
    let mut rules = all();
    if !rules.contains(&rule) {
        rules.push(rule);
    }
    store(&rules)
}

pub fn remove(rule: &Value) -> Result<(), String> {
    let mut rules = all();
    rules.retain(|r| r != rule);
    store(&rules)
}
