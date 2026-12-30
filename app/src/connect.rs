//! Adds Buddy to an agent's own settings, or takes it out again, when the user presses the button.
//! Everything else in those files stays as it is, and a copy is kept before the first change.
use serde_json::{Map, Value, json};
use std::{fs, path::PathBuf};

const MINE: &str = "buddy-hook";

fn home() -> PathBuf {
    std::env::var_os("BUDDY_HOME").or_else(|| std::env::var_os("USERPROFILE")).unwrap_or_default().into()
}

struct Agent {
    settings: PathBuf,
    installed: bool,
}

fn agent(name: &str) -> Option<Agent> {
    let home = home();
    Some(match name {
        "claude" => Agent { settings: home.join(".claude\\settings.json"), installed: home.join(".claude").is_dir() },
        "codex" => {
            let own = std::env::var_os("CODEX_HOME").filter(|_| std::env::var_os("BUDDY_HOME").is_none());
            let dir = own.map_or(home.join(".codex"), PathBuf::from);
            Agent { settings: dir.join("hooks.json"), installed: dir.is_dir() }
        }
        "anti" => {
            let dir = home.join(".gemini");
            let installed = ["antigravity", "antigravity-ide", "antigravity-cli"].iter().any(|d| dir.join(d).is_dir());
            Agent { settings: dir.join("config\\hooks.json"), installed }
        }
        _ => return None,
    })
}

fn hook() -> Result<String, String> {
    let file = std::env::current_exe().map_err(|e| e.to_string())?.with_file_name("buddy-hook.exe");
    if file.exists() { Ok(file.display().to_string()) } else { Err("buddy-hook.exe is missing next to Buddy.".into()) }
}

/// One line that works in cmd and in PowerShell, also when the path has spaces.
fn line(exe: &str, name: &str) -> String {
    if exe.chars().all(|c| c.is_ascii_alphanumeric() || "\\:._-".contains(c)) { format!("{exe} {name}") } else { format!("cmd /d /s /c \"\"{exe}\" {name}\"") }
}

/// The entries Buddy needs, as (event, entry).
fn wanted(name: &str, exe: &str) -> Vec<(&'static str, Value)> {
    let claude = |matcher: &str, limit: u32| json!({"matcher": matcher, "hooks": [{"type": "command", "command": exe, "args": ["claude"], "timeout": limit}]});
    let command = line(exe, name);
    let one = |limit: u32| json!({"type": "command", "command": command, "timeout": limit});
    // Codex lists hooks by this text, so the user can see which ones to trust.
    let group = |limit: u32| json!({"hooks": [{"type": "command", "command": command, "timeout": limit, "statusMessage": "Buddy Island"}]});
    match name {
        "claude" => vec![
            ("PermissionRequest", claude("", 600)),
            ("PostToolUse", claude("AskUserQuestion|ExitPlanMode", 5)),
            ("UserPromptSubmit", claude("", 5)),
            ("Stop", claude("", 5)),
            ("StopFailure", claude("", 5)),
            ("Interrupt", claude("", 5)),
            ("SessionEnd", claude("", 5)),
        ],
        "codex" => {
            let mut ask = group(600);
            ask["hooks"][0]["statusMessage"] = "Waiting for your answer in Buddy Island".into();
            vec![("PermissionRequest", ask), ("UserPromptSubmit", group(5)), ("Stop", group(5)), ("Interrupt", group(3)), ("SessionEnd", group(3))]
        }
        _ => vec![("PreToolUse", json!({"matcher": "run_command", "hooks": [one(600)]})), ("PreInvocation", one(5)), ("Stop", one(5))],
    }
}

/// Claude Code and Codex list events under "hooks"; Antigravity under a name of Buddy's own.
fn section(name: &str) -> &'static str {
    if name == "anti" { "buddy-island" } else { "hooks" }
}

fn is_mine(handler: &Value) -> bool {
    handler["command"].as_str().is_some_and(|c| c.contains(MINE))
}

/// Takes Buddy's entries out of one event and leaves everyone else's.
fn without(list: &mut Vec<Value>) {
    list.retain_mut(|entry| {
        if is_mine(entry) {
            return false;
        }
        let Some(handlers) = entry["hooks"].as_array_mut() else { return true };
        let before = handlers.len();
        handlers.retain(|h| !is_mine(h));
        handlers.len() == before || !handlers.is_empty()
    });
}

fn add(mut all: Value, name: &str, exe: &str) -> Result<Value, String> {
    const ODD: &str = "That settings file isn't in the form Buddy knows, so nothing was changed.";
    let root = all.as_object_mut().ok_or(ODD)?;
    let events = root.entry(section(name)).or_insert_with(|| json!({})).as_object_mut().ok_or(ODD)?;
    for (event, entry) in wanted(name, exe) {
        let list = events.entry(event).or_insert_with(|| json!([])).as_array_mut().ok_or(ODD)?;
        // The text alone doesn't matter: changing it would make Codex ask for trust again.
        let same = |old: &Value| {
            let (mut old, mut new) = (old.clone(), entry.clone());
            for e in [&mut old, &mut new] {
                if let Some(h) = e.pointer_mut("/hooks/0").and_then(Value::as_object_mut) {
                    h.remove("statusMessage");
                }
            }
            old == new
        };
        if !list.iter().any(same) {
            without(list);
            list.push(entry);
        }
    }
    Ok(all)
}

fn remove(mut all: Value, name: &str) -> Value {
    if let Some(events) = all[section(name)].as_object_mut() {
        events.retain(|_, list| {
            let Some(list) = list.as_array_mut() else { return true };
            let before = list.len();
            without(list);
            list.len() == before || !list.is_empty()
        });
        if events.is_empty() && name == "anti" {
            all.as_object_mut().map(|o| o.shift_remove(section(name)));
        }
    }
    all
}

fn read(agent: &Agent) -> Result<Value, String> {
    match fs::read_to_string(&agent.settings) {
        Ok(text) if text.trim().is_empty() => Ok(Value::Object(Map::new())),
        Ok(text) => serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| "Buddy can't read that settings file, so nothing was changed.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Object(Map::new())),
        Err(e) => Err(e.to_string()),
    }
}

/// The program an agent brings for signing in, from the usual places it installs itself.
pub fn program(name: &str) -> Option<PathBuf> {
    let (home, local) = (PathBuf::from(std::env::var_os("USERPROFILE")?), PathBuf::from(std::env::var_os("LOCALAPPDATA")?));
    let newest = |root: PathBuf, begins: &str, inner: &str| {
        let all = fs::read_dir(root).ok()?.flatten().filter(|e| e.file_name().to_string_lossy().starts_with(begins)).map(|e| e.path().join(inner)).filter(|p| p.is_file());
        all.max_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok())
    };
    match name {
        "claude" => Some(home.join(".local\\bin\\claude.exe")).filter(|p| p.is_file()).or_else(|| newest(home.join(".vscode\\extensions"), "anthropic.claude-code-", "resources\\native-binary\\claude.exe")),
        "codex" => newest(local.join("OpenAI\\Codex\\bin"), "", "codex.exe"),
        _ => [local.join("Programs\\antigravity\\Antigravity.exe"), local.join("Programs\\Antigravity IDE\\Antigravity IDE.exe")].into_iter().find(|p| p.is_file()),
    }
}

pub fn quiet(program: PathBuf, args: &[&str]) -> std::process::Command {
    use std::os::windows::process::CommandExt;
    let mut c = std::process::Command::new(program);
    c.args(args).creation_flags(crate::get::NO_WINDOW).stdin(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    c
}

/// Only yes or no. The account itself, which these programs also report, is dropped here.
fn signed_in(name: &str) -> Option<bool> {
    match name {
        "claude" => {
            let out = quiet(program(name)?, &["auth", "status"]).output().ok()?;
            serde_json::from_slice::<Value>(&out.stdout).ok()?["loggedIn"].as_bool()
        }
        "codex" => Some(quiet(program(name)?, &["login", "status"]).stdout(std::process::Stdio::null()).status().ok()?.success()),
        _ => None,
    }
}

pub fn sign_in(name: &str) -> Result<(), String> {
    let program = program(name).ok_or("Buddy can't find that program. Open it yourself and sign in there.")?;
    let args: &[&str] = match name {
        "claude" => &["auth", "login"],
        "codex" => &["login"],
        _ => &[],
    };
    quiet(program, args).stdout(std::process::Stdio::null()).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Asked separately, because the agents take a moment to answer.
pub fn accounts() -> Value {
    std::thread::scope(|s| {
        let codex = s.spawn(|| signed_in("codex"));
        json!({"claude": signed_in("claude"), "codex": codex.join().ok().flatten()})
    })
}

pub fn state() -> Value {
    let mut out = json!({});
    for name in ["claude", "codex", "anti"] {
        let Some(agent) = agent(name) else { continue };
        let connected = hook().and_then(|exe| { let now = read(&agent)?; Ok(add(now.clone(), name, &exe)? == now) }).unwrap_or(false);
        out[name] = json!({"installed": agent.installed, "connected": connected, "file": agent.settings});
    }
    out
}

pub fn set(name: &str, on: bool) -> Result<(), String> {
    let agent = agent(name).ok_or("Buddy doesn't know that agent.")?;
    let now = read(&agent)?;
    let new = if on { add(now.clone(), name, &hook()?)? } else { remove(now.clone(), name) };
    if new == now {
        return Ok(());
    }
    let say = |e: std::io::Error| format!("Couldn't change the settings: {e}");
    if let Some(dir) = agent.settings.parent() {
        fs::create_dir_all(dir).map_err(say)?;
    }
    if agent.settings.exists() && !now.to_string().contains(MINE) {
        fs::copy(&agent.settings, agent.settings.with_extension("before-buddy.json")).map_err(say)?;
    }
    // Written next to it first, so a crash can't leave half a file.
    let half = agent.settings.with_extension("buddy-new");
    fs::write(&half, serde_json::to_string_pretty(&new).map_err(|e| e.to_string())? + "\n").map_err(say)?;
    fs::rename(&half, &agent.settings).map_err(say)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_touches_its_own_entries() {
        let other = json!({"hooks": [{"type": "command", "command": "other.exe", "timeout": "5"}]});
        for name in ["claude", "codex", "anti"] {
            let start = json!({"zebra": 1, "hooks": {"Stop": [other], "Weird": [other]}, "apple": [2]});
            let on = add(start.clone(), name, "C:\\a\\buddy-hook.exe").unwrap();
            assert_eq!(add(on.clone(), name, "C:\\a\\buddy-hook.exe").unwrap(), on);
            assert_eq!(on["hooks"]["Stop"][0], other);
            // Moving Buddy replaces its entries instead of doubling them.
            let moved = add(on.clone(), name, "C:\\b c\\buddy-hook.exe").unwrap();
            assert_eq!(moved.to_string().matches(MINE).count(), on.to_string().matches(MINE).count());
            assert_eq!(remove(moved, name).to_string(), start.to_string());
        }
        assert!(add(json!({"hooks": []}), "codex", "x").is_err() && add(json!([]), "claude", "x").is_err());
        assert_eq!(line("C:\\a\\buddy-hook.exe", "codex"), "C:\\a\\buddy-hook.exe codex");
        assert_eq!(line("C:\\a b\\buddy-hook.exe", "codex"), "cmd /d /s /c \"\"C:\\a b\\buddy-hook.exe\" codex\"");
    }
}
