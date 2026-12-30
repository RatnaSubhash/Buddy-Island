//! Shared by the island and the bridge: the pipe name, the agent request and the risk check.
pub mod agents;
pub mod risk;

use serde_json::{Value, json};

/// One pipe per Windows user, so two people on one computer never see each other's requests.
pub fn pipe_name() -> String {
    let user: String = std::env::var("USERNAME")
        .unwrap_or_default()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect();
    let test = std::env::var("BUDDY_PIPE").unwrap_or_default();
    format!(r"\\.\pipe\buddy-island-{user}{test}")
}

/// Rules and undo copies live here, outside any project.
pub fn data_dir() -> std::path::PathBuf {
    match std::env::var_os("BUDDY_DATA") {
        Some(dir) => dir.into(),
        None => std::path::PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("BuddyIsland").join("data"),
    }
}

/// Watches Claude Code's session log to notice that a request was answered in its own window.
/// The log format isn't documented, so when it changes the only effect is that an
/// answered request stays in Buddy until the user clears it.
pub struct Watch {
    pub tool: String,
    pub input: Value,
    id: Option<String>,
}

impl Watch {
    pub fn new(tool: &str, input: &Value) -> Self {
        Self { tool: tool.into(), input: input.clone(), id: None }
    }
    fn same(&self, name: &Value, input: &Value) -> bool {
        name == self.tool.as_str() && *input == self.input
    }
    /// Lines from before the request only tell us its id.
    pub fn before(&mut self, line: &str) {
        let Ok(row) = serde_json::from_str::<Value>(line) else { return };
        for part in row["message"]["content"].as_array().into_iter().flatten() {
            if part["type"] == "tool_use" && self.same(&part["name"], &part["input"]) {
                self.id = part["id"].as_str().map(String::from);
            }
        }
    }
    /// Lines from after the request: true once it was allowed, denied or abandoned.
    pub fn settled(&mut self, line: &str) -> bool {
        self.before(line);
        let Ok(row) = serde_json::from_str::<Value>(line) else { return false };
        if row["type"] == "call-started" {
            return match (&self.id, row["toolUseId"].as_str()) {
                (Some(id), Some(started)) => id == started,
                _ => self.same(&row["name"], &row["input"]),
            };
        }
        self.id.is_some()
            && row["type"] == "user"
            && row["message"]["content"].as_array().into_iter().flatten().any(|p| p["type"] == "tool_result" && p["tool_use_id"].as_str() == self.id.as_deref())
    }
}

/// What an agent is doing, for the resting island. It never carries prompts, replies or commands.
pub fn status(event: &Value) -> Option<Value> {
    let own = event["tool_name"].as_str().is_some_and(needs_own_window);
    let state = match event["hook_event_name"].as_str()? {
        "UserPromptSubmit" => "working",
        "PostToolUse" if own => "working",
        "PermissionRequest" if own => "question",
        "Stop" => "done",
        "StopFailure" => "error",
        "Interrupt" => "stopped",
        "SessionEnd" => "closed",
        _ => return None,
    };
    // Only whether Claude's last line asks the user something, never the line itself.
    let asks = state == "done" && event["last_assistant_message"].as_str().and_then(|t| t.trim().lines().last()).is_some_and(|l| l.contains('?'));
    let error = if state == "error" { &event["error"] } else { &Value::Null };
    Some(json!({"status": state, "session": event["session_id"], "folder": event["cwd"], "error": error, "asks": asks}))
}

/// Requests that need a real answer in the agent's own window, not a yes or no.
pub fn needs_own_window(tool: &str) -> bool {
    matches!(tool, "AskUserQuestion" | "ExitPlanMode")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_never_carries_what_was_said() {
        let ev = |name: &str, tool: &str| json!({"hook_event_name": name, "tool_name": tool, "session_id": "s", "cwd": "C:\\p", "prompt": "SECRET", "last_assistant_message": "SECRET", "tool_input": "SECRET", "error": "rate_limit"});
        for (name, tool, want) in [("UserPromptSubmit", "", "working"), ("Stop", "", "done"), ("StopFailure", "", "error"), ("Interrupt", "", "stopped"), ("SessionEnd", "", "closed"), ("PermissionRequest", "AskUserQuestion", "question"), ("PostToolUse", "AskUserQuestion", "working")] {
            let s = status(&ev(name, tool)).unwrap();
            assert_eq!(s["status"], want);
            assert!(!s.to_string().contains("SECRET"));
        }
        let asks = |t: &str| status(&json!({"hook_event_name": "Stop", "last_assistant_message": t})).unwrap()["asks"] == true;
        assert!(asks("Done.\n\nShall I push it?") && !asks("Why? Because.\n\nAll finished.") && !asks(""));
        assert!(status(&ev("PermissionRequest", "Bash")).is_none() && status(&ev("PostToolUse", "Bash")).is_none());
    }

    #[test]
    fn notices_answers_given_elsewhere() {
        let input = json!({"command": "ls"});
        let used = |id: &str| json!({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": id, "name": "Bash", "input": input}]}}).to_string();
        let started = |id: &str| json!({"type": "call-started", "toolUseId": id, "name": "Bash", "input": input}).to_string();
        let result = |id: &str| json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": id, "is_error": true}]}}).to_string();
        let mut w = Watch::new("Bash", &input);
        w.before(&used("a"));
        assert!(!w.settled("not json"));
        assert!(!w.settled(&started("b")));
        assert!(!w.settled(&result("b")));
        assert!(w.settled(&started("a")));
        assert!(w.settled(&result("a")));
        assert!(!Watch::new("Bash", &input).settled(&result("a")));
    }
}
