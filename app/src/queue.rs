//! Tasks the user lined up. When Claude finishes, it gets the next one for that same chat.
use serde_json::{Value, json};
use std::sync::Mutex;

/// (task id, session id, text)
static TASKS: Mutex<Vec<(u64, String, String)>> = Mutex::new(Vec::new());

/// The island keeps the list and sends it whole after every change; while paused it sends none.
pub fn set(tasks: Vec<(u64, String, String)>) {
    *TASKS.lock().unwrap() = tasks;
}

/// Turns "done" into the next task, unless Claude asked the user something. Returns what to send back.
pub fn next(status: &mut Value) -> Option<String> {
    let session = status["session"].as_str()?.to_owned();
    let mut tasks = TASKS.lock().unwrap();
    let at = tasks.iter().position(|t| t.1 == session)?;
    if status["asks"] == true {
        status["held"] = true.into();
        return None;
    }
    let (id, _, text) = tasks.remove(at);
    status["status"] = "working".into();
    status["started"] = id.into();
    Some(json!({ "next": text }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hands_out_in_order_to_the_right_chat() {
        set(vec![(1, "b".into(), "other".into()), (2, "a".into(), "first".into()), (3, "a".into(), "second".into())]);
        let done = |asks: bool| json!({"status": "done", "session": "a", "asks": asks});
        let mut s = done(true);
        assert!(next(&mut s).is_none() && s["held"] == true && s["status"] == "done");
        let mut s = done(false);
        assert_eq!(next(&mut s).unwrap(), r#"{"next":"first"}"#);
        assert_eq!((&s["status"], &s["started"]), (&json!("working"), &json!(2)));
        assert_eq!(next(&mut done(false)).unwrap(), r#"{"next":"second"}"#);
        assert!(next(&mut done(false)).is_none());
    }
}
