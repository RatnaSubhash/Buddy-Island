//! What Ask can do outside Buddy: open a web page, open an app from the Start menu, and find a video.
//! Words from the user never become a command or a path: a page must be a plain https link, and an app is
//! only ever picked from the list Windows itself gives.
use serde_json::{Value, json};
use std::{io::Write, path::PathBuf, process::{Command, Stdio}};
use windows::{
    Win32::{
        Foundation::{CloseHandle, HWND, PROPERTYKEY},
        Storage::EnhancedStorage::PKEY_AppUserModel_ID,
        System::{Com::CoTaskMemFree, Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW}},
        UI::{
            Shell::{BHID_EnumItems, IEnumShellItems, IShellItem, IShellItem2, SHCreateItemFromParsingName, SIGDN_NORMALDISPLAY},
            WindowsAndMessaging::{GetWindowThreadProcessId, IsIconic, SW_RESTORE, SetForegroundWindow, ShowWindow},
        },
    },
    core::{GUID, Interface, PWSTR, Result as Win, w},
};

use crate::{get, online, phone};

const BROWSERS: [(&str, &str); 6] = [("chrome", "chrome.exe"), ("edge", "msedge.exe"), ("brave", "brave.exe"), ("firefox", "firefox.exe"), ("opera", "opera.exe"), ("vivaldi", "vivaldi.exe")];

/// What people call them, and what the Start menu does.
const SHORT: [(&str, &str); 5] = [("vs code", "visual studio code"), ("vscode", "visual studio code"), ("calc", "calculator"), ("explorer", "file explorer"), ("my files", "file explorer")];

/// Test copies only write down what they would have opened.
pub fn tried(what: &str) -> bool {
    std::env::var_os("BUDDY_DATA").is_some() && std::fs::OpenOptions::new().create(true).append(true).open(buddy_core::data_dir().join("did.txt")).and_then(|mut f| writeln!(f, "{what}")).is_ok()
}

fn browser(name: &str) -> Option<PathBuf> {
    let file = BROWSERS.iter().find(|b| b.0 == name)?.1;
    let key = format!("Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\{file}");
    [windows_registry::CURRENT_USER, windows_registry::LOCAL_MACHINE].iter().find_map(|root| {
        let path = PathBuf::from(root.open(&key).ok()?.get_string("").ok()?.trim_matches('"'));
        path.is_file().then_some(path)
    })
}

/// Opens the page in that browser, or in the usual one when it isn't there. True when it was the one asked for.
pub fn site(url: &str, name: &str) -> Result<bool, String> {
    if !online::is_link(url) {
        return Err("That isn't a safe link.".into());
    }
    if std::env::var_os("BUDDY_DATA").is_some() {
        let known = name.is_empty() || matches!(name, "chrome" | "edge");
        tried(&format!("{url} {name}"));
        return Ok(known);
    }
    if let Some(path) = browser(name) {
        return Command::new(path).arg(url).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_| true).map_err(|e| e.to_string());
    }
    phone::start(url).map(|_| name.is_empty())
}

struct App {
    name: String,
    id: String,
    exe: String,
}

/// Everything in the Start menu, as Windows lists it.
fn all() -> Win<Vec<App>> {
    const TARGET: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xb9b4b3fc_2b51_4a42_b5d8_324146afcf25), pid: 2 };
    let text = |p: PWSTR| unsafe {
        let s = p.to_string().unwrap_or_default();
        CoTaskMemFree(Some(p.0 as _));
        s
    };
    let mut found = Vec::new();
    unsafe {
        let folder: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let mut one = [None];
            if items.Next(&mut one, None).is_err() {
                break;
            }
            let Some(item) = one[0].take() else { break };
            let more: IShellItem2 = item.cast()?;
            let (Ok(name), Ok(id)) = (item.GetDisplayName(SIGDN_NORMALDISPLAY).map(text), more.GetString(&PKEY_AppUserModel_ID).map(text)) else { continue };
            found.push(App { name, id, exe: more.GetString(&TARGET).map(text).unwrap_or_default() });
        }
    }
    Ok(found)
}

fn plain(text: &str) -> String {
    text.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// How many letters have to change.
fn far(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.chars().enumerate() {
        let mut last = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let now = (last + usize::from(x != *y)).min(row[j] + 1).min(row[j + 1] + 1);
            last = row[j + 1];
            row[j + 1] = now;
        }
    }
    row[b.len()]
}

/// The app that fits best: the same name, then one that starts with it, then one that has all the words, then a small typing mistake.
fn best<'a>(names: &[&'a str], wanted: &str, exact: bool) -> Option<&'a str> {
    let mut want = plain(wanted);
    if let Some(short) = SHORT.iter().find(|s| s.0 == want) {
        want = short.1.into();
    }
    if want.is_empty() {
        return None;
    }
    let grade = |name: &str| {
        let name = plain(name);
        let has = |word: &str| name.split(' ').any(|w| w == word);
        if name == want || name.replace(' ', "") == want.replace(' ', "") { Some(0) }
        else if exact || name.starts_with("uninstall") { None }
        // "Visual Studio 2022" is Visual Studio; Visual Studio Code is something else.
        else if name.strip_prefix(want.as_str()).is_some_and(|rest| rest.starts_with(' ') && rest.chars().all(|c| c == ' ' || c.is_ascii_digit())) { Some(1) }
        else if name.starts_with(&format!("{want} ")) { Some(2) }
        else if want.split(' ').all(has) { Some(3) }
        else if want.len() >= 5 && far(&name, &want) <= want.len() / 5 { Some(4) }
        else { None }
    };
    names.iter().filter_map(|n| Some((grade(n)?, n.len(), *n))).min().map(|x| x.2)
}

fn runs(window: HWND, exe: &str) -> bool {
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return false };
        let (mut name, mut size) = ([0u16; 1024], 1024u32);
        let done = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(name.as_mut_ptr()), &mut size);
        let _ = CloseHandle(p);
        done.is_ok() && String::from_utf16_lossy(&name[..size as usize]).eq_ignore_ascii_case(exe)
    }
}

/// Brings the app forward when it is open already, and opens it otherwise.
pub fn app(wanted: &str, exact: bool) -> Result<Value, String> {
    if std::env::var_os("BUDDY_DATA").is_some() {
        let name = best(&["Google Chrome", "Spotify", "Visual Studio Code", "Calculator", "Uninstall Spotify"], wanted, exact).ok_or("none")?;
        tried(&format!("app {name}"));
        return Ok(json!({"name": name, "was": name == "Calculator"}));
    }
    phone::with_shell(|| {
        let all = all().map_err(|e| e.message())?;
        let name = best(&all.iter().map(|a| a.name.as_str()).collect::<Vec<_>>(), wanted, exact).ok_or("none")?;
        let app = all.iter().find(|a| a.name == name).ok_or("none")?;
        // A folder window that happens to be open isn't what "open File Explorer" means.
        let shared = app.exe.is_empty() || app.exe.to_lowercase().ends_with("\\explorer.exe");
        let open = phone::windows().into_iter().find(|w| phone::package(*w).as_deref() == Some(app.id.as_str()) || (!shared && runs(*w, &app.exe)));
        if let Some(window) = open.filter(|_| app.id != "Microsoft.Windows.Explorer") {
            unsafe {
                if IsIconic(window).as_bool() {
                    let _ = ShowWindow(window, SW_RESTORE);
                }
                if SetForegroundWindow(window).as_bool() {
                    return Ok(json!({"name": app.name, "was": true}));
                }
            }
        }
        phone::start(&format!("shell:AppsFolder\\{}", app.id))?;
        Ok(json!({"name": app.name, "was": false}))
    })
}

fn encoded(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Spotify's own search, in the app when it is there. False when it isn't.
pub fn spotify(query: &str) -> Result<bool, String> {
    let link = format!("spotify:search:{}", encoded(query));
    if tried(&link) {
        return Ok(true);
    }
    if windows_registry::CLASSES_ROOT.open("spotify").is_err() {
        return Ok(false);
    }
    phone::start(&link).map(|_| true)
}

/// A chat with the text already in it. The user reads it there and presses send. False when the app isn't there.
pub fn message(phone: &str, text: &str) -> Result<bool, String> {
    if !(phone.is_empty() || (7..=15).contains(&phone.len()) && phone.bytes().all(|b| b.is_ascii_digit())) {
        return Err("That isn't a phone number.".into());
    }
    let text: String = text.chars().take(500).collect();
    let link = format!("whatsapp://send?{}text={}", if phone.is_empty() { String::new() } else { format!("phone={phone}&") }, encoded(&text));
    if tried(&link) {
        return Ok(true);
    }
    if windows_registry::CLASSES_ROOT.open("whatsapp").is_err() {
        return Ok(false);
    }
    phone::start(&link).map(|_| true)
}

/// The first few videos on a page of YouTube's search. The page has no official form, so nothing is taken for granted.
fn videos(page: &str) -> Vec<Value> {
    fn walk(at: &Value, out: &mut Vec<Value>) {
        if out.len() >= 5 {
            return;
        }
        match at {
            Value::Object(all) => {
                if let Some(v) = all.get("videoRenderer") {
                    let (id, title) = (v["videoId"].as_str().unwrap_or(""), v["title"]["runs"][0]["text"].as_str().unwrap_or(""));
                    if id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') && !title.is_empty() {
                        out.push(json!({"id": id, "title": title.chars().take(140).collect::<String>(), "by": v["ownerText"]["runs"][0]["text"].as_str().unwrap_or(""), "long": v["lengthText"]["simpleText"].as_str().unwrap_or("")}));
                    }
                }
                all.values().for_each(|x| walk(x, out));
            }
            Value::Array(all) => all.iter().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    let mut out = Vec::new();
    let Some((_, rest)) = page.split_once("ytInitialData = ") else { return out };
    if let Some(Ok(all)) = serde_json::Deserializer::from_str(rest).into_iter::<Value>().next() {
        walk(&all, &mut out);
    }
    out
}

/// Free and without a key: the page anyone gets who searches there. Empty when it can't be read.
pub fn find(query: &str) -> Vec<Value> {
    let query: String = query.chars().take(150).collect();
    let mut curl = get::system("curl.exe");
    curl.args(["-s", "-f", "-G", "-L", "--compressed", "--max-time", "8", "-A", "BuddyIsland/1.1", "-H", "Accept-Language: en", "-H", "Cookie: SOCS=CAI", "--data-urlencode"]).arg(format!("search_query={query}"));
    match std::env::var("BUDDY_YOUTUBE") {
        Ok(test) => { curl.arg(format!("{test}/results")); }
        Err(_) if std::env::var_os("BUDDY_DATA").is_some() => return vec![],
        Err(_) => { curl.args(["--proto", "=https", "https://www.youtube.com/results"]); }
    }
    curl.stdout(Stdio::piped()).output().map(|o| videos(&String::from_utf8_lossy(&o.stdout))).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_the_right_app() {
        let all = ["Google Chrome", "Visual Studio Code", "Visual Studio 2022", "Uninstall Spotify", "Spotify", "Spotify Helper", "Settings", "WhatsApp"];
        for (say, want) in [("chrome", "Google Chrome"), ("spotify", "Spotify"), ("Whats App", "WhatsApp"), ("whatsap", "WhatsApp"), ("spotfy", "Spotify"), ("vs code", "Visual Studio Code"), ("studio code", "Visual Studio Code"), ("visual studio", "Visual Studio 2022"), ("setings", "Settings"), ("uninstall spotify", "Uninstall Spotify"), ("source licences", ""), ("", ""), ("..\\calc.exe", "")] {
            assert_eq!(best(&all, say, false).unwrap_or(""), want, "{say}");
        }
        assert_eq!(best(&all, "google", true), None);
        assert_eq!(best(&all, "whatsapp", true), Some("WhatsApp"));
    }

    #[test]
    fn reads_the_videos_and_nothing_odd() {
        let page = r#"<script>var ytInitialData = {"a":[{"videoRenderer":{"videoId":"POgI73j8W48","title":{"runs":[{"text":"One; {two}"}]},"ownerText":{"runs":[{"text":"Me"}]},"lengthText":{"simpleText":"4:11"}}},{"videoRenderer":{"videoId":"\"&calc","title":{"runs":[{"text":"Bad"}]}}},{"videoRenderer":{"videoId":"abcdefghi-_"}}]};</script>"#;
        assert_eq!(videos(page), [json!({"id": "POgI73j8W48", "title": "One; {two}", "by": "Me", "long": "4:11"})]);
        assert!(videos("nothing").is_empty() && videos("ytInitialData = {broken").is_empty());
        assert_eq!(encoded("a&b é"), "a%26b%20%C3%A9");
    }

    #[test]
    fn refuses_what_is_not_a_web_page() {
        for bad in ["calc", "file:///c:/windows/notepad.exe", "https://a.org/\" --flag", "ms-settings:", "http://a.org"] {
            assert!(site(bad, "chrome").is_err(), "{bad}");
        }
        for bad in ["123", "12345678x", "1234567&text=x", "1234567890123456"] {
            assert!(message(bad, "hi").is_err(), "{bad}");
        }
    }

    /// Reads the real Start menu and the real YouTube: `cargo test really_finds -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn really_finds() {
        let all = phone::with_shell(|| all().unwrap());
        let names: Vec<_> = all.iter().map(|a| a.name.as_str()).collect();
        println!("{} apps; chrome is {:?}, at {:?}", all.len(), best(&names, "chrome", false), browser("chrome").is_some());
        assert!(all.len() > 10 && best(&names, "calculator", false).is_some());
        let found = find("bindaas");
        println!("{}", found[0]["title"]);
        assert!(found.len() > 2);
    }

    /// Asks the real model on this PC: `cargo test really_guesses -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn really_guesses() {
        for (say, act) in [("i feel like hearing bindaas right now", "play"), ("could use some lo-fi music", "play"), ("get my college website vtop up", "open"), ("that music was lovely yesterday", ""), ("the spotify app keeps crashing", "")] {
            let got = crate::ai::guess(say).unwrap();
            println!("{say}: {got}");
            assert_eq!(got["do"].as_str().unwrap_or(""), act, "{say}");
        }
    }
}
