//! Receives permission requests from the bridge and waits for the user's choice.
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    io,
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::windows::named_pipe::{NamedPipeServer, ServerOptions},
    sync::oneshot,
};

/// Seconds before an unanswered request is denied; 0 leaves it to Claude Code.
pub static DENY_AFTER: AtomicU64 = AtomicU64::new(0);
const LARGEST: u64 = 8 * 1024 * 1024;

#[derive(Default)]
pub struct Asks {
    next: AtomicU64,
    open: Mutex<BTreeMap<u64, (Value, oneshot::Sender<String>)>>,
}

impl Asks {
    /// Sends the choice. For an allowed file change it first keeps a copy and returns its key.
    pub fn answer(&self, id: u64, choice: String) -> Option<String> {
        let (ask, reply) = self.open.lock().unwrap().remove(&id)?;
        let key = if choice == "allow" { crate::undo::keep(&ask) } else { None };
        let _ = reply.send(choice);
        key
    }
    /// Hands back the requests of agents that show nothing themselves while Buddy holds them.
    pub fn let_go(&self) {
        let held: Vec<u64> = self.waiting().iter().filter(|a| buddy_core::agents::waits_for_buddy(a["agent"].as_str().unwrap_or_default())).filter_map(|a| a["id"].as_u64()).collect();
        for id in held {
            self.answer(id, "skip".into());
        }
    }
    pub fn get(&self, id: u64) -> Option<Value> {
        self.open.lock().unwrap().get(&id).map(|(ask, _)| ask.clone())
    }
    pub fn waiting(&self) -> Vec<Value> {
        self.open.lock().unwrap().values().map(|(ask, _)| ask.clone()).collect()
    }
}

pub async fn listen(app: AppHandle) -> io::Result<()> {
    let name = buddy_core::pipe_name();
    let mut server = ServerOptions::new().first_pipe_instance(true).create(&name)?;
    loop {
        server.connect().await?;
        let next = ServerOptions::new().create(&name)?;
        let client = std::mem::replace(&mut server, next);
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = serve(app, client).await;
        });
    }
}

async fn serve(app: AppHandle, client: NamedPipeServer) -> io::Result<()> {
    let (read, mut write) = tokio::io::split(client);
    let mut read = BufReader::new(read.take(LARGEST));
    let mut line = String::new();
    read.read_line(&mut line).await?;
    let Ok(mut request) = serde_json::from_str::<Value>(&line) else { return Ok(()) };

    if request["status"].is_string() {
        if request["status"] == "done"
            && let Some(task) = crate::queue::next(&mut request)
        {
            write.write_all(format!("{task}\n").as_bytes()).await?;
            write.flush().await?;
            let _ = app.emit("status", request);
            let _ = tokio::time::timeout(std::time::Duration::from_secs(3), read.read(&mut [0u8; 1])).await;
            return Ok(());
        }
        let _ = app.emit("status", request);
        return Ok(());
    }
    let asks = app.state::<Asks>();
    let id = asks.next.fetch_add(1, Ordering::Relaxed) + 1;
    let tool = request["tool_name"].as_str().unwrap_or("unknown");
    let ask = json!({
        "id": id,
        "agent": request["agent"],
        "tool": tool,
        "input": request["tool_input"],
        "folder": request["cwd"],
        "risk": buddy_core::risk::check(tool, &request["tool_input"]),
    });
    if crate::rules::allows(&ask) {
        write.write_all(b"allow\n").await?;
        write.flush().await?;
        let _ = app.emit("auto", ask);
        let _ = tokio::time::timeout(std::time::Duration::from_secs(5), read.read(&mut [0u8; 1])).await;
        return Ok(());
    }
    // Hidden, nobody would see the question, and these agents show nothing until Buddy lets go.
    if crate::hidden() && buddy_core::agents::waits_for_buddy(request["agent"].as_str().unwrap_or_default()) {
        write.write_all(b"skip\n").await?;
        write.flush().await?;
        let _ = tokio::time::timeout(std::time::Duration::from_secs(5), read.read(&mut [0u8; 1])).await;
        return Ok(());
    }
    let (reply, choice) = oneshot::channel();
    asks.open.lock().unwrap().insert(id, (ask.clone(), reply));
    let _ = app.emit("ask", ask);

    let limit = DENY_AFTER.load(Ordering::Relaxed);
    let late = async {
        if limit == 0 { std::future::pending::<()>().await }
        tokio::time::sleep(std::time::Duration::from_secs(limit)).await;
    };
    let mut end = [0u8; 1];
    tokio::select! {
        choice = choice => {
            if let Ok(choice) = choice {
                if choice == "skip" {
                    let _ = app.emit("gone", id);
                }
                write.write_all(format!("{choice}\n").as_bytes()).await?;
                write.flush().await?;
                // Wait until the bridge has read it before closing the pipe.
                let _ = tokio::time::timeout(std::time::Duration::from_secs(5), read.read(&mut end)).await;
            }
        }
        _ = late => {
            asks.open.lock().unwrap().remove(&id);
            write.write_all(b"late\n").await?;
            write.flush().await?;
            let _ = app.emit("late", id);
            let _ = tokio::time::timeout(std::time::Duration::from_secs(5), read.read(&mut end)).await;
        }
        // The bridge went away: the request was answered in the agent's own window or timed out.
        _ = read.read(&mut end) => {
            asks.open.lock().unwrap().remove(&id);
            let _ = app.emit("gone", id);
        }
    }
    Ok(())
}
