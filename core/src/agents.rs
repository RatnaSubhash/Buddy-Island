//! Each agent words its hooks differently. Everything is turned into one form here, and the
//! user's choice back into the form that agent reads.
use serde_json::{Value, json};

/// How long Buddy may hold a request of an agent that shows nothing itself while it waits.
/// These agents stop waiting after 600 seconds, so Buddy hands the question back before that.
pub const HAND_BACK: u64 = 570;

/// Claude Code asks in its own window at the same time; the others wait for Buddy first.
pub fn waits_for_buddy(agent: &str) -> bool {
    agent != "claude"
}

/// Codex already speaks like Claude Code. Antigravity's events are renamed; `Null` means not for Buddy.
pub fn read(agent: &str, event: Value) -> Value {
    if agent != "anti" {
        return event;
    }
    let id = &event["conversationId"];
    let folder = event["workspacePaths"].as_array().and_then(|w| w.first()).unwrap_or(&event["cwd"]);
    let mut out = json!({"session_id": id, "cwd": folder});
    let helper = event["rootConversationId"].as_str().is_some_and(|root| !root.is_empty() && Some(root) != id.as_str());
    let name = match event["hookEventName"].as_str().unwrap_or_default() {
        "PreToolUse" if event["toolCall"]["name"] == "run_command" => {
            let args = &event["toolCall"]["args"];
            out["tool_name"] = "Bash".into();
            out["tool_input"] = json!({"command": args["CommandLine"]});
            if args["BypassSandbox"] == true {
                out["tool_input"]["outside_sandbox"] = true.into();
            }
            "PermissionRequest"
        }
        // The status is about the chat the user sees, not the helpers it starts.
        _ if helper => return Value::Null,
        "PreInvocation" if event["invocationNum"] == 0 => "UserPromptSubmit",
        "Stop" if event["fullyIdle"] == false => return Value::Null,
        "Stop" => match event["terminationReason"].as_str().unwrap_or_default() {
            "USER_CANCELED" => "Interrupt",
            why if why == "ERROR" || why.starts_with("MAX_") => {
                out["error"] = if why == "ERROR" { "error" } else { "limit" }.into();
                "StopFailure"
            }
            _ => "Stop",
        },
        _ => return Value::Null,
    };
    out["hook_event_name"] = name.into();
    out
}

/// The user's choice in the agent's own form. `None` means Buddy has no opinion, and the
/// agent carries on with its normal questions.
pub fn answer(agent: &str, choice: &str) -> Option<Value> {
    let (allow, why) = match choice {
        "allow" => (true, ""),
        "deny" => (false, "The user denied this in Buddy Island."),
        "late" => (false, "Nobody answered in Buddy Island in time, so it was denied."),
        _ => return None,
    };
    if agent == "anti" {
        // This still respects the rules the user set in Antigravity itself.
        return Some(if allow { json!({"decision": "auto_approve"}) } else { json!({"decision": "deny", "reason": why}) });
    }
    let decision = if allow { json!({"behavior": "allow"}) } else { json!({"behavior": "deny", "message": why}) };
    Some(json!({"hookSpecificOutput": {"hookEventName": "PermissionRequest", "decision": decision}}))
}

/// Makes the agent go on with a task the user lined up in Buddy.
pub fn next(agent: &str, reply: &str) -> Option<Value> {
    let reply: Value = serde_json::from_str(reply).ok()?;
    let task = reply["next"].as_str().filter(|t| !t.trim().is_empty())?;
    let go = if agent == "anti" { "continue" } else { "block" };
    Some(json!({"decision": go, "reason": format!("The user lined up this next task in Buddy Island. Please do it now:\n\n{task}")}))
}

/// What to print when Buddy has nothing to say. Antigravity expects an object;
/// an empty one leaves its normal permission checks in charge.
pub fn nothing(agent: &str) -> &'static str {
    if agent == "anti" { "{}" } else { "" }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_clear_choice_becomes_an_answer() {
        for agent in ["claude", "codex"] {
            assert_eq!(answer(agent, "allow").unwrap()["hookSpecificOutput"]["decision"], json!({"behavior": "allow"}));
            assert_eq!(answer(agent, "deny").unwrap()["hookSpecificOutput"]["decision"]["behavior"], "deny");
        }
        assert_eq!(answer("anti", "allow").unwrap(), json!({"decision": "auto_approve"}));
        assert_eq!(answer("anti", "late").unwrap()["decision"], "deny");
        for other in ["", "skip", "ALLOW", "yes"] {
            assert!(["claude", "codex", "anti"].iter().all(|a| answer(a, other).is_none()));
        }
    }

    #[test]
    fn understands_antigravity() {
        let ev = |name: &str, more: Value| {
            let mut e = json!({"hookEventName": name, "conversationId": "c", "rootConversationId": "c", "workspacePaths": ["C:\\p"], "lastUserInput": "SECRET"});
            e.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            read("anti", e)
        };
        let run = ev("PreToolUse", json!({"toolCall": {"name": "run_command", "args": {"CommandLine": "npm test", "BypassSandbox": true}}}));
        assert_eq!(run, json!({"session_id": "c", "cwd": "C:\\p", "tool_name": "Bash", "tool_input": {"command": "npm test", "outside_sandbox": true}, "hook_event_name": "PermissionRequest"}));
        assert!(ev("PreToolUse", json!({"toolCall": {"name": "read_file"}})).is_null());
        assert_eq!(ev("PreInvocation", json!({"invocationNum": 0}))["hook_event_name"], "UserPromptSubmit");
        assert!(ev("PreInvocation", json!({"invocationNum": 3})).is_null());
        for (why, want) in [("NO_TOOL_CALL", "Stop"), ("USER_CANCELED", "Interrupt"), ("ERROR", "StopFailure"), ("MAX_INVOCATIONS", "StopFailure")] {
            let e = ev("Stop", json!({"terminationReason": why, "fullyIdle": true}));
            assert_eq!(e["hook_event_name"], want);
            assert!(!e.to_string().contains("SECRET"));
        }
        assert!(ev("Stop", json!({"fullyIdle": false})).is_null());
        assert!(ev("Stop", json!({"conversationId": "helper", "fullyIdle": true})).is_null());
    }

    #[test]
    fn next_task_in_each_form() {
        assert_eq!(next("codex", r#"{"next":"x"}"#).unwrap()["decision"], "block");
        assert_eq!(next("anti", r#"{"next":"x"}"#).unwrap()["decision"], "continue");
        assert!(next("claude", r#"{"next":" "}"#).is_none() && next("claude", "").is_none());
    }
}
