//! What is going on around Buddy: a distracting window, a call, and whether anyone is there.
//! Window titles are only compared here; just the matching name from the user's own list goes on.
use serde_json::{Value, json};
use windows::Win32::{
    System::SystemInformation::{GetSystemTimeAsFileTime, GetTickCount, GetTickCount64},
    UI::{
        Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
        WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId},
    },
};
use windows_registry::{CURRENT_USER, Key};

const BROWSERS: [&str; 9] = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc", "zen", "comet"];

/// A site puts its own name first or last in the title: "Some video - YouTube - Google Chrome".
fn matches(program: &str, title: &str, name: &str) -> bool {
    let (program, title, name) = (program.to_lowercase(), title.to_lowercase(), name.trim().to_lowercase());
    if name.is_empty() {
        return false;
    }
    if !BROWSERS.contains(&program.as_str()) {
        return program == name || title == name;
    }
    let plain = title.replace(['\u{2013}', '\u{2014}', '|', '\u{2022}', '\u{b7}'], "-").replace(" / ", " - ").replace(" : ", " - ");
    let mut parts: Vec<&str> = plain.split(" - ").map(str::trim).collect();
    // The last part is the browser, and Edge puts its profile before that.
    let ends = ["chrome", "edge", "firefox", "brave", "opera", "vivaldi", "arc", "browser", "personal", "work", "comet"];
    while parts.len() > 1 && parts.last().is_some_and(|p| ends.iter().any(|e| p.ends_with(e))) {
        parts.pop();
    }
    // Edge adds "and 3 more pages", and unread counts come first: "(3) YouTube".
    let clean = |p: &str| {
        let p = p.split_once(" more page").and_then(|(p, _)| p.rsplit_once(" and ")).map_or(p, |(p, _)| p);
        match p.strip_prefix('(').and_then(|r| r.split_once(") ")) {
            Some((n, rest)) if n.chars().all(|c| c.is_ascii_digit() || c == '+') => rest.to_owned(),
            _ => p.to_owned(),
        }
    };
    let sides = [parts.first(), parts.last()];
    sides.into_iter().flatten().any(|p| clean(p) == name) || (name == "reddit" && parts.last().is_some_and(|p| p.starts_with("r/")))
}

fn distraction(names: &[String]) -> Option<String> {
    if names.is_empty() {
        return None;
    }
    let (mut pid, mut text) = (0, [0u16; 512]);
    let n = unsafe {
        let window = GetForegroundWindow();
        GetWindowThreadProcessId(window, Some(&mut pid));
        GetWindowTextW(window, &mut text)
    };
    let (program, title) = (crate::dev::process_name(pid)?, String::from_utf16_lossy(&text[..n as usize]));
    names.iter().find(|name| matches(&program, &title, name)).cloned()
}

/// Seconds since the mouse or keyboard was last used.
fn idle() -> u32 {
    let mut last = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe { if GetLastInputInfo(&mut last).as_bool() { GetTickCount().wrapping_sub(last.dwTime) / 1000 } else { 0 } }
}

/// Windows notes when each program starts and stops using the microphone. Nothing is listened to.
fn in_call() -> bool {
    let Ok(all) = CURRENT_USER.open("Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone") else { return false };
    let started = unsafe {
        let now = GetSystemTimeAsFileTime();
        ((u64::from(now.dwHighDateTime) << 32) | u64::from(now.dwLowDateTime)).saturating_sub(GetTickCount64() * 10_000)
    };
    // A note from before this start of Windows is left over from a crash.
    let busy = |key: &Key, name: &str| {
        !name.to_lowercase().contains("buddy-island.exe")
            && key.open(name).is_ok_and(|k| k.get_u64("LastUsedTimeStop").is_ok_and(|t| t == 0) && k.get_u64("LastUsedTimeStart").is_ok_and(|t| t > started))
    };
    let any = |key: &Key| key.keys().is_ok_and(|mut names| names.any(|n| busy(key, &n)));
    any(&all) || all.open("NonPackaged").is_ok_and(|k| any(&k))
}

pub fn news(names: &[String]) -> Value {
    json!({"idle": idle(), "call": in_call(), "distraction": distraction(names), "net": crate::sys::network()})
}

/// Test copies use a key of their own, so they never change what starts with Windows.
fn run_key() -> windows_registry::Result<Key> {
    CURRENT_USER.create(if std::env::var_os("BUDDY_DATA").is_some() { "Software\\BuddyIslandTest" } else { "Software\\Microsoft\\Windows\\CurrentVersion\\Run" })
}

/// Whether Buddy starts with Windows. With a value it changes that first.
pub fn starts(set: Option<bool>) -> Result<bool, String> {
    let say = |e: windows::core::Error| e.message();
    let (key, exe) = (run_key().map_err(say)?, std::env::current_exe().map_err(|e| e.to_string())?);
    let line = format!("\"{}\"", exe.display());
    match set {
        Some(true) => key.set_string("Buddy Island", &line).map_err(say)?,
        Some(false) if key.get_string("Buddy Island").is_ok() => key.remove_value("Buddy Island").map_err(say)?,
        _ => {}
    }
    Ok(key.get_string("Buddy Island").is_ok_and(|now| now == line))
}

#[cfg(test)]
mod tests {
    use super::matches;

    #[test]
    fn knows_a_site_by_its_title() {
        for title in ["YouTube - Google Chrome", "(3) Cats - YouTube - Google Chrome", "(12) YouTube - Google Chrome"] {
            assert!(matches("chrome", title, "YouTube"), "{title}");
        }
        assert!(matches("msedge", "Cats - YouTube and 3 more pages - Personal - Microsoft\u{200b} Edge", "YouTube"));
        assert!(matches("msedge", "Cats - YouTube - Personal - Microsoft\u{200b} Edge", "YouTube"));
        assert!(matches("firefox", "Home / X \u{2014} Mozilla Firefox", "X"));
        assert!(matches("chrome", "Why is my borrow moved? : r/rust - Google Chrome", "Reddit"));
        assert!(matches("Discord", "#general | Friends - Discord", "Discord"));
        for title in ["YouTube API reference - Google for Developers - Google Chrome", "Fix X in Rust - Stack Overflow - Google Chrome", ""] {
            assert!(!matches("chrome", title, "YouTube") && !matches("chrome", title, "X"), "{title}");
        }
        assert!(!matches("Code", "youtube.ts - app - Visual Studio Code", "YouTube") && !matches("chrome", "YouTube", " "));
    }
}
