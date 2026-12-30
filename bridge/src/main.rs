//! Claude Code, Codex and Antigravity start this when they want permission, and when a turn
//! starts or ends. The first argument says which agent it is. For a status it sends one line;
//! only a finished turn can bring back an answer, the next task the user lined up. It hands a
//! request to the island and prints the answer. If the island is closed, or anything goes
//! wrong, it has no opinion, and the agent asks the way it always does.
use buddy_core::{agents, risk};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::{fs::OpenOptions, thread::sleep, time::Duration};

const PIPE_BUSY: i32 = 231;

fn ask(agent: &str) -> Option<String> {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).ok()?;
    let event = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let mut request = agents::read(agent, event);
    let status = buddy_core::status(&request);
    if let Some(status) = &status {
        request = status.clone();
    } else if request["hook_event_name"] != "PermissionRequest" {
        return None;
    }
    // Antigravity calls this for every command, also ones it would never ask about.
    // Harmless ones go back to its own checks at once.
    if agent == "anti" && status.is_none() && risk::check("Bash", &request["tool_input"]).level == risk::Level::Low {
        return None;
    }
    request["agent"] = agent.into();

    let name = buddy_core::pipe_name();
    let mut pipe = (0..20).find_map(|_| match OpenOptions::new().read(true).write(true).open(&name) {
        Ok(pipe) => Some(Some(pipe)),
        Err(e) if e.raw_os_error() == Some(PIPE_BUSY) => {
            sleep(Duration::from_millis(50));
            None
        }
        Err(_) => Some(None),
    })??;
    pipe.write_all(format!("{request}\n").as_bytes()).ok()?;
    if let Some(status) = status {
        if status["status"] != "done" {
            return None;
        }
        let mut answer = String::new();
        BufReader::new(pipe).read_line(&mut answer).ok()?;
        return agents::next(agent, &answer).map(|a| a.to_string());
    }
    if agents::waits_for_buddy(agent) {
        // The agent shows its own question only after Buddy lets go.
        let silent = agents::nothing(agent);
        std::thread::spawn(move || {
            sleep(Duration::from_secs(agents::HAND_BACK));
            print!("{silent}");
            let _ = std::io::stdout().flush();
            std::process::exit(0);
        });
    } else {
        watch(&request);
    }
    let mut answer = String::new();
    BufReader::new(pipe).read_line(&mut answer).ok()?;
    agents::answer(agent, answer.trim()).map(|a| a.to_string())
}

/// Leaves without an answer as soon as the user has answered in Claude Code's own window.
fn watch(request: &serde_json::Value) {
    let Some(mut log) = request["transcript_path"].as_str().and_then(|p| std::fs::File::open(p).ok()) else { return };
    let mut watch = buddy_core::Watch::new(request["tool_name"].as_str().unwrap_or_default(), &request["tool_input"]);
    let end = log.metadata().map(|m| m.len()).unwrap_or(0);
    let mut tail = Vec::new();
    if log.seek(SeekFrom::Start(end.saturating_sub(1 << 20))).is_err() || (&mut log).take(1 << 20).read_to_end(&mut tail).is_err() {
        return;
    }
    String::from_utf8_lossy(&tail).lines().for_each(|line| watch.before(line));
    std::thread::spawn(move || {
        let mut rest = Vec::new();
        loop {
            sleep(Duration::from_millis(300));
            if log.read_to_end(&mut rest).is_err() {
                return;
            }
            while let Some(cut) = rest.iter().position(|b| *b == b'\n') {
                let line: Vec<u8> = rest.drain(..=cut).collect();
                if watch.settled(&String::from_utf8_lossy(&line)) {
                    std::process::exit(0);
                }
            }
        }
    });
}

fn main() {
    let agent = std::env::args().nth(1).unwrap_or_else(|| "claude".into());
    print!("{}", ask(&agent).unwrap_or_else(|| agents::nothing(&agent).into()));
}
