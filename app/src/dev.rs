//! Developer tools: git status, local servers, single commands and language versions.
use buddy_core::risk::{self, Level};
use serde_json::{Value, json};
use std::{
    io::Read,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use windows::{
    Win32::{
        Foundation::CloseHandle,
        System::Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE, QueryFullProcessImageNameW, TerminateProcess},
    },
    core::PWSTR,
};

const NO_WINDOW: u32 = 0x0800_0000;
type Answer = Result<Value, String>;

fn hidden(program: &str) -> Command {
    let mut c = Command::new(program);
    c.creation_flags(NO_WINDOW).stdin(Stdio::null());
    c
}

fn folder(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if p.is_absolute() && p.is_dir() { Ok(p) } else { Err("That folder isn't there.".into()) }
}

/// Reads the state of a project. It changes nothing, and turns off the one git setting that could start a program.
pub fn git(path: &str) -> Answer {
    let dir = folder(path)?;
    let run = |args: &[&str]| -> Result<String, String> {
        let out = hidden("git").arg("--no-optional-locks").args(["-c", "core.fsmonitor=false", "-c", "core.quotepath=false"]).arg("-C").arg(&dir).args(args).output().map_err(|_| "Git isn't installed.")?;
        if out.status.success() { Ok(String::from_utf8_lossy(&out.stdout).into_owned()) } else { Err("This folder isn't a git project.".into()) }
    };
    let status = run(&["status", "--porcelain=v1", "--branch"])?;
    let mut lines = status.lines();
    let head = lines.next().unwrap_or("## ").trim_start_matches("## ").trim_start_matches("No commits yet on ");
    let (names, extra) = head.split_once(" [").unwrap_or((head, ""));
    let count = |word: &str| extra.split([',', ']']).find_map(|p| p.trim().strip_prefix(word)?.trim().parse::<u32>().ok()).unwrap_or(0);
    let changes: Vec<Value> = lines
        .filter(|l| l.len() > 3 && l.is_char_boundary(3))
        .map(|l| {
            let kind = match &l[..2] {
                "??" => "New",
                c if c.contains('U') || c == "AA" || c == "DD" => "Conflict",
                c if c.contains('D') => "Deleted",
                c if c.contains('R') => "Renamed",
                c if c.contains('A') => "New",
                _ => "Changed",
            };
            json!({"file": l[3..].trim_matches('"'), "kind": kind})
        })
        .collect();
    let last = run(&["log", "-1", "--format=%s, %cr"]).unwrap_or_default();
    Ok(json!({"branch": names.split("...").next(), "remote": names.contains("..."), "ahead": count("ahead"), "behind": count("behind"),
        "total": changes.len(), "changes": changes.into_iter().take(60).collect::<Vec<_>>(), "last": last.trim()}))
}

fn path_of(pid: u32) -> Option<PathBuf> {
    let mut name = [0u16; 1024];
    let mut size = name.len() as u32;
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let done = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut size);
        let _ = CloseHandle(p);
        done.ok()?;
    }
    Some(PathBuf::from(String::from_utf16_lossy(&name[..size as usize])))
}

pub fn process_name(pid: u32) -> Option<String> {
    Some(path_of(pid)?.file_stem()?.to_string_lossy().into_owned())
}

/// The program behind a process id, unless it belongs to Windows or can't be opened.
fn program(pid: u32) -> Option<PathBuf> {
    let path = path_of(pid)?;
    let windows = std::env::var("SystemRoot").unwrap_or("C:\\Windows".into()).to_lowercase();
    (!path.to_string_lossy().to_lowercase().starts_with(&(windows + "\\"))).then_some(path)
}

/// Finds "address:port" rows that wait for connections. The word for that state is translated, the zero port isn't.
fn listening(table: &str) -> Vec<(u16, u32)> {
    let mut all: Vec<(u16, u32)> = table
        .lines()
        .filter_map(|l| {
            let c: Vec<&str> = l.split_whitespace().collect();
            if c.len() < 5 || c[0] != "TCP" || !matches!(c[2], "0.0.0.0:0" | "[::]:0") {
                return None;
            }
            Some((c[1].rsplit(':').next()?.parse().ok()?, c.last()?.parse().ok()?))
        })
        .collect();
    all.sort();
    all.dedup();
    all
}

fn table() -> Result<Vec<(u16, u32)>, String> {
    let out = hidden("netstat").args(["-ano"]).output().map_err(|e| e.to_string())?;
    Ok(listening(&String::from_utf8_lossy(&out.stdout)))
}

pub fn servers() -> Answer {
    let me = std::process::id();
    Ok(table()?.into_iter().filter(|s| s.1 != me).filter_map(|(port, pid)| {
        let name = program(pid)?.file_stem()?.to_string_lossy().into_owned();
        Some(json!({"port": port, "pid": pid, "name": name}))
    }).collect())
}

/// Stops one server, after checking that the same program still holds that port.
pub fn stop_server(port: u16, pid: u32, name: &str) -> Result<(), String> {
    let same = table()?.contains(&(port, pid)) && pid != std::process::id() && program(pid).and_then(|p| Some(p.file_stem()?.to_string_lossy() == name)).unwrap_or(false);
    if !same {
        return Err("That server already changed, so nothing was stopped.".into());
    }
    unsafe {
        let p = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|_| "Windows doesn't let Buddy stop that one.")?;
        let done = TerminateProcess(p, 1);
        let _ = CloseHandle(p);
        done.map_err(|e| e.message())
    }
}

pub fn risk_of(command: &str) -> Value {
    json!(risk::check("PowerShell", &json!({"command": command})))
}

static RUNNING: Mutex<Option<u32>> = Mutex::new(None);

/// Runs one command in a project folder. High-risk ones only run when the user confirmed them.
pub fn run(path: &str, command: &str, confirmed: bool, env: Option<String>) -> Answer {
    let dir = folder(path)?;
    if command.trim().is_empty() || command.contains(['\n', '\r']) {
        return Err("Type one command.".into());
    }
    if !confirmed && risk::check("PowerShell", &json!({"command": command})).level == Level::High {
        return Err("confirm".into());
    }
    let mut c = hidden("powershell");
    // The exit code of the last program decides pass or fail; a PowerShell error counts as a fail too.
    // Many PCs block npm's PowerShell script, so its normal program is used and that setting is left alone.
    let script = format!("foreach($n in 'npm','npx','pnpm','yarn'){{if(Get-Command \"$n.cmd\" -EA 0){{Set-Alias $n \"$n.cmd\"}}}};[Console]::OutputEncoding=[Text.Encoding]::UTF8;$global:LASTEXITCODE=$null;{command}\nif($null -ne $LASTEXITCODE){{exit $LASTEXITCODE}}elseif(-not $?){{exit 1}}");
    c.args(["-NoProfile", "-NonInteractive", "-Command", &script]).current_dir(&dir).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(bin) = env.filter(|b| Path::new(b).is_dir()) {
        c.env("PATH", format!("{bin};{}", std::env::var("PATH").unwrap_or_default()));
    }
    let mut child = {
        let mut now = RUNNING.lock().unwrap();
        if now.is_some() {
            return Err("Another command is still running.".into());
        }
        let child = c.spawn().map_err(|e| e.to_string())?;
        *now = Some(child.id());
        child
    };
    let read = |mut from: Box<dyn Read + Send>| {
        thread::spawn(move || {
            // Only the end is kept, so a noisy command can't fill the memory.
            let (mut keep, mut part) = (Vec::new(), [0u8; 8192]);
            while let Ok(n @ 1..) = from.read(&mut part) {
                keep.extend_from_slice(&part[..n]);
                if keep.len() > 200_000 {
                    keep.drain(..100_000);
                }
            }
            keep
        })
    };
    let (out, err) = (read(Box::new(child.stdout.take().unwrap())), read(Box::new(child.stderr.take().unwrap())));
    let start = Instant::now();
    let mut late = false;
    let code = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s.code(),
            Err(_) => break None,
            _ if start.elapsed() > Duration::from_secs(600) && !late => {
                late = true;
                stop();
            }
            _ => thread::sleep(Duration::from_millis(40)),
        }
    };
    *RUNNING.lock().unwrap() = None;
    // A server started in the background can keep the pipes open, so don't wait for it for ever.
    let end = Instant::now() + Duration::from_secs(2);
    while !(out.is_finished() && err.is_finished()) && Instant::now() < end {
        thread::sleep(Duration::from_millis(20));
    }
    let text = |t: thread::JoinHandle<Vec<u8>>| if t.is_finished() { String::from_utf8_lossy(&t.join().unwrap_or_default()).into_owned() } else { String::new() };
    let all = format!("{}{}", text(out), text(err));
    let tail: String = { let n = all.chars().count(); all.chars().skip(n.saturating_sub(8000)).collect() };
    Ok(json!({"ok": code == Some(0), "code": code, "late": late, "seconds": start.elapsed().as_secs(), "text": tail.trim_end()}))
}

/// Stops the running command and everything it started.
pub fn stop() {
    let pid = *RUNNING.lock().unwrap();
    if let Some(pid) = pid {
        let _ = hidden("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).output();
    }
}

/// The usual test command of a project, and the language versions it could use.
pub fn project(path: &str) -> Answer {
    let dir = folder(path)?;
    let read = |f: &str| std::fs::read_to_string(dir.join(f)).unwrap_or_default();
    let script = serde_json::from_str::<Value>(&read("package.json")).ok().and_then(|p| p["scripts"]["test"].as_str().map(str::to_owned));
    let test = if script.is_some_and(|s| !s.contains("no test specified")) {
        "npm test"
    } else if dir.join("Cargo.toml").exists() {
        "cargo test"
    } else if dir.join("pyproject.toml").exists() || dir.join("pytest.ini").exists() || dir.join("tests").is_dir() {
        "python -m pytest"
    } else {
        ""
    };
    let mut found = Vec::new();
    for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
        let bin = entry.path().join("Scripts");
        if entry.path().join("pyvenv.cfg").exists() && bin.join("python.exe").exists() {
            found.push(json!({"name": format!("Python in {}", entry.file_name().to_string_lossy()), "bin": bin}));
        }
    }
    let add = |found: &mut Vec<Value>, name: String, bin: PathBuf| {
        if !found.iter().any(|f| f["bin"] == json!(bin)) {
            found.push(json!({"name": name, "bin": bin}));
        }
    };
    if let Ok(out) = hidden("py").arg("-0p").output() {
        for line in String::from_utf8_lossy(&out.stdout).lines() {
            let Some(version) = line.trim().strip_prefix("-V:").and_then(|l| l.split_whitespace().next()) else { continue };
            if let Some(exe) = line.find(":\\").map(|i| PathBuf::from(line[i - 1..].trim())).filter(|e| e.exists()) {
                add(&mut found, format!("Python {version}"), exe.parent().unwrap().into());
            }
        }
    }
    let nodes = [std::env::var("NVM_HOME").map(PathBuf::from), std::env::var("APPDATA").map(|a| PathBuf::from(a).join("fnm\\node-versions"))];
    for entry in nodes.into_iter().flatten().filter_map(|d| std::fs::read_dir(d).ok()).flatten().flatten() {
        for bin in [entry.path(), entry.path().join("installation")] {
            if bin.join("node.exe").exists() {
                add(&mut found, format!("Node {}", entry.file_name().to_string_lossy().trim_start_matches('v')), bin);
            }
        }
    }
    Ok(json!({"test": test, "versions": found}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_servers_in_any_language() {
        let t = "  TCP    127.0.0.1:3000   0.0.0.0:0   LISTENING   42\n  TCP  [::]:3000  [::]:0  ABHÖREN  42\n  TCP  1.2.3.4:5000  9.9.9.9:443  ESTABLISHED 7\n  UDP  0.0.0.0:53  *:*  9\n";
        assert_eq!(listening(t), [(3000, 42)]);
    }

    #[test]
    fn runs_reports_and_refuses() {
        let dir = std::env::temp_dir();
        let dir = dir.to_str().unwrap();
        let ok = run(dir, "Write-Output 'héllo'", true, None).unwrap();
        assert_eq!((ok["ok"].as_bool(), ok["text"].as_str()), (Some(true), Some("héllo")));
        assert_eq!(run(dir, "cmd /c exit 3", true, None).unwrap()["code"], 3);
        assert_eq!(run(dir, "Get-Item no-such-file-here", true, None).unwrap()["ok"], false);
        assert_eq!(run(dir, "rm -rf something", false, None).unwrap_err(), "confirm");
        assert!(run("C:\\no\\such\\folder", "ls", true, None).is_err());
        let waiting = thread::spawn(|| run(std::env::temp_dir().to_str().unwrap(), "Start-Sleep 30", true, None).unwrap());
        thread::sleep(Duration::from_millis(1200));
        stop();
        let stopped = waiting.join().unwrap();
        assert!(stopped["ok"] == false && stopped["seconds"].as_u64().unwrap() < 10);
    }

    #[test]
    fn never_stops_the_wrong_program() {
        let open = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = open.local_addr().unwrap().port();
        assert!(table().unwrap().contains(&(port, std::process::id())));
        assert!(stop_server(port, std::process::id(), "anything").is_err());
        assert!(program(4).is_none());
    }
}
