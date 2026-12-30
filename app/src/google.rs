//! The user's own Google Calendar and Gmail, through a sign-in that belongs to them: they make a free
//! personal client in their Google account, so no company or server stands in between. Read only.
//! Of mail, only who wrote and the subject can be seen; the permission doesn't cover what a mail says.
use crate::get;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::TcpListener,
    path::PathBuf,
    process::Stdio,
    sync::{Mutex, PoisonError, atomic::{AtomicBool, Ordering}},
    time::{Duration, Instant},
};
use windows::Win32::{
    Foundation::{HLOCAL, LocalFree},
    Security::Cryptography::{BCRYPT_USE_SYSTEM_PREFERRED_RNG, BCryptGenRandom, CRYPT_INTEGER_BLOB, CryptProtectData, CryptUnprotectData},
};

const CALENDAR: &str = "https://www.googleapis.com/auth/calendar.events.readonly";
const MAIL: &str = "https://www.googleapis.com/auth/gmail.metadata";
const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Test copies talk to a pretend Google on this PC, and never to the real one.
fn base(real: &str) -> String {
    match std::env::var("BUDDY_GOOGLE") {
        Ok(own) => own,
        Err(_) if std::env::var_os("BUDDY_DATA").is_some() => "http://127.0.0.1:1".into(),
        Err(_) => real.into(),
    }
}

fn file() -> PathBuf {
    buddy_core::data_dir().join("google.bin")
}

/// Locks or unlocks bytes with the user's own Windows account.
fn seal(bytes: &[u8], lock: bool) -> Option<Vec<u8>> {
    let (from, mut to) = (CRYPT_INTEGER_BLOB { cbData: bytes.len() as u32, pbData: bytes.as_ptr().cast_mut() }, CRYPT_INTEGER_BLOB::default());
    unsafe {
        if lock { CryptProtectData(&from, None, None, None, None, 0, &mut to) } else { CryptUnprotectData(&from, None, None, None, None, 0, &mut to) }.ok()?;
        let out = std::slice::from_raw_parts(to.pbData, to.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(to.pbData.cast())));
        Some(out)
    }
}

/// Every connected account: its own key, sign-in and address.
fn saved() -> Vec<Value> {
    let Some(all) = std::fs::read(file()).ok().and_then(|b| serde_json::from_slice::<Value>(&seal(&b, false)?).ok()) else { return Vec::new() };
    match all {
        Value::Array(list) => list,
        // The first version kept a single account.
        mut one => {
            one["key"] = json!("first");
            vec![one]
        }
    }
}

/// Reads, changes and writes the accounts in one go, so two changes can't undo each other.
fn change(how: impl FnOnce(&mut Vec<Value>)) -> Result<(), String> {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = saved();
    how(&mut all);
    if all.is_empty() {
        return if file().exists() { std::fs::remove_file(file()).map_err(|e| e.to_string()) } else { Ok(()) };
    }
    let locked = seal(Value::Array(all).to_string().as_bytes(), true).ok_or("Windows couldn't lock the key away.")?;
    // Written next to it first: a crash half way must not lose the sign-ins.
    let fresh = file().with_extension("new");
    std::fs::write(&fresh, locked).and_then(|()| std::fs::rename(&fresh, file())).map_err(|e| e.to_string())
}

fn base64url(bytes: &[u8]) -> String {
    let mut out = String::new();
    for c in bytes.chunks(3) {
        let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..=c.len() {
            out.push(LETTERS[(n >> (18 - 6 * i) & 63) as usize] as char);
        }
    }
    out
}

fn random() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    unsafe { BCryptGenRandom(None, &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) }.ok().map_err(|e| e.message())?;
    Ok(base64url(&bytes))
}

fn escape(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Keys go in through the pipe, because other programs can see a command line.
fn curl(lines: &[(&str, String)]) -> Result<Vec<Value>, String> {
    let mut c = get::system("curl.exe");
    c.args(["-s", "--max-time", "20", "--proto", if std::env::var_os("BUDDY_GOOGLE").is_some() { "=http" } else { "=https" }, "-K", "-"]);
    let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
    let config: String = lines.iter().map(|(k, v)| format!("{k} = \"{}\"\n", v.replace('\\', "\\\\").replace('"', "\\\"").replace(['\r', '\n'], ""))).collect();
    child.stdin.take().ok_or("curl")?.write_all(config.as_bytes()).map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.stdout.is_empty() {
        return Err("Google can't be reached right now.".into());
    }
    Ok(serde_json::Deserializer::from_slice(&out.stdout).into_iter::<Value>().map_while(Result::ok).collect())
}

fn form(url: String, fields: &[(&str, &str)]) -> Result<Value, String> {
    let mut lines = vec![("url", url)];
    lines.extend(fields.iter().map(|(k, v)| ("data-urlencode", format!("{k}={v}"))));
    curl(&lines)?.into_iter().next().ok_or_else(|| "Google's answer made no sense.".into())
}

static STOP: AtomicBool = AtomicBool::new(false);

/// The user changed their mind while the browser was open.
pub fn stop() {
    STOP.store(true, Ordering::Relaxed);
}

/// Opens Google's own page and waits until the user is done there.
pub fn sign_in(id: &str, secret: &str) -> Result<(), String> {
    static BUSY: Mutex<()> = Mutex::new(());
    let _one = BUSY.try_lock().map_err(|_| "Finish signing in, in your browser.")?;
    let (mut id, mut secret) = (id.trim().to_string(), secret.trim().to_string());
    // Both left empty: use the key that is already there.
    if let (true, Some(first)) = (id.is_empty() && secret.is_empty(), saved().first()) {
        (id, secret) = (first["id"].as_str().unwrap_or_default().into(), first["secret"].as_str().unwrap_or_default().into());
    }
    let (id, secret) = (id.as_str(), secret.as_str());
    if !id.ends_with(".apps.googleusercontent.com") || id.contains(char::is_whitespace) || secret.len() < 10 {
        return Err("That isn't a client ID and secret from Google. The ID ends in .apps.googleusercontent.com.".into());
    }
    let door = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let back = format!("http://127.0.0.1:{}", door.local_addr().map_err(|e| e.to_string())?.port());
    let (check, state) = (random()?, random()?);
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&state={state}&access_type=offline&prompt=consent%20select_account",
        escape(id), escape(&back), escape(&format!("{CALENDAR} {MAIL}")), base64url(&Sha256::digest(check.as_bytes()))
    );
    if std::env::var_os("BUDDY_DATA").is_some() {
        std::fs::write(buddy_core::data_dir().join("google-page.txt"), &url).map_err(|e| e.to_string())?;
    } else {
        crate::phone::start(&url)?;
    }
    let code = wait(&door, &state)?;
    let got = form(base("https://oauth2.googleapis.com") + "/token", &[("client_id", id), ("client_secret", secret), ("code", &code), ("code_verifier", &check), ("grant_type", "authorization_code"), ("redirect_uri", &back)])?;
    let Some(refresh) = got["refresh_token"].as_str() else { return Err("Google didn't finish the sign-in. Check the client ID and secret, and try again.".into()) };
    let email = got["access_token"].as_str().and_then(address).unwrap_or_default();
    let account = json!({"key": random()?, "id": id, "secret": secret, "refresh": refresh, "email": email});
    change(|all| {
        // Signing in again replaces the old sign-in of that address.
        all.retain(|a| email.is_empty() || a["email"] != email.as_str());
        all.push(account);
    })
}

fn address(token: &str) -> Option<String> {
    let url = base("https://gmail.googleapis.com") + "/gmail/v1/users/me/profile";
    let got = curl(&[("url", url), ("header", format!("Authorization: Bearer {token}"))]).ok()?;
    got.first()?["emailAddress"].as_str().map(str::to_owned)
}

fn wait(door: &TcpListener, state: &str) -> Result<String, String> {
    door.set_nonblocking(true).map_err(|e| e.to_string())?;
    STOP.store(false, Ordering::Relaxed);
    let begun = Instant::now();
    while !STOP.load(Ordering::Relaxed) && begun.elapsed() < Duration::from_secs(300) {
        let Ok((mut guest, _)) = door.accept() else {
            std::thread::sleep(Duration::from_millis(200));
            continue;
        };
        let _ = guest.set_nonblocking(false);
        let _ = guest.set_read_timeout(Some(Duration::from_secs(3)));
        let mut bytes = [0u8; 8192];
        let n = guest.read(&mut bytes).unwrap_or(0);
        let ask = String::from_utf8_lossy(&bytes[..n]).into_owned();
        let query = ask.split(' ').nth(1).and_then(|p| p.split_once('?')).map_or("", |p| p.1);
        let value = |name: &str| query.split('&').find_map(|p| p.strip_prefix(name)?.strip_prefix('=')).map(unescape);
        // Anything that doesn't know the secret word isn't Google's answer.
        let ours = value("state").as_deref() == Some(state);
        let words = if !ours { "Nothing to see here." } else if value("code").is_some() { "Done. You can close this page and go back to Buddy." } else { "Nothing was connected. You can close this page." };
        let page = format!("<!doctype html><meta charset=utf-8><title>Buddy Island</title><body style='background:#000;color:#f3f2f0;font:18px sans-serif;display:grid;place-items:center;height:90vh'><p>{words}");
        let _ = write!(guest, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len());
        if ours {
            return value("code").ok_or_else(|| "Google wasn't allowed to connect, so nothing changed.".into());
        }
    }
    Err("The sign-in wasn't finished, so nothing changed.".into())
}

fn unescape(text: &str) -> String {
    let (mut out, bytes, mut i) = (Vec::new(), text.as_bytes(), 0);
    while i < bytes.len() {
        match bytes.get(i + 1..i + 3).filter(|_| bytes[i] == b'%').and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok()) {
            Some(b) => {
                out.push(b);
                i += 3;
            }
            None => {
                out.push(bytes[i]);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

static TOKENS: Mutex<Option<HashMap<String, (String, Instant)>>> = Mutex::new(None);

fn token(account: &Value) -> Result<String, String> {
    let word = |k: &str| account[k].as_str().unwrap_or_default().to_string();
    if let Some((token, until)) = TOKENS.lock().unwrap().as_ref().and_then(|t| t.get(&word("key"))) {
        if Instant::now() < *until {
            return Ok(token.clone());
        }
    }
    let got = form(base("https://oauth2.googleapis.com") + "/token", &[("client_id", &word("id")), ("client_secret", &word("secret")), ("refresh_token", &word("refresh")), ("grant_type", "refresh_token")])?;
    let Some(token) = got["access_token"].as_str() else {
        return Err(if got["error"] == "invalid_grant" { "Google ended this sign-in. Remove the account and connect it again.".into() } else { "Google didn't accept the sign-in.".into() });
    };
    TOKENS.lock().unwrap().get_or_insert_default().insert(word("key"), (token.into(), Instant::now() + Duration::from_secs(got["expires_in"].as_u64().unwrap_or(3600).saturating_sub(120))));
    Ok(token.into())
}

/// What the page may know about each account: never a key.
pub fn accounts() -> Vec<Value> {
    saved().iter().map(|a| json!({"key": a["key"], "email": a["email"]})).collect()
}

pub fn disconnect(key: &str) -> Result<(), String> {
    if let Some(refresh) = saved().iter().find(|a| a["key"] == key).and_then(|a| a["refresh"].as_str()) {
        // Also ends it at Google. Without internet the key is still thrown away here.
        let _ = form(base("https://oauth2.googleapis.com") + "/revoke", &[("token", refresh)]);
    }
    if let Some(tokens) = TOKENS.lock().unwrap().as_mut() {
        tokens.remove(key);
    }
    change(|all| all.retain(|a| a["key"] != key))
}

fn why(answer: &Value) -> Option<String> {
    let code = answer["error"]["code"].as_i64()?;
    Some(if code == 403 { "Turn on the Google Calendar API and the Gmail API in your Google project, or allow both while signing in.".into() } else { format!("Google said no ({code}).") })
}

/// Events from today on. `from` and `to` are times as Google writes them.
fn events(token: &str, from: &str, to: &str) -> Result<Vec<Value>, String> {
    let url = format!("{}/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=60&timeMin={}&timeMax={}", base("https://www.googleapis.com"), escape(from), escape(to));
    let got = curl(&[("url", url), ("header", format!("Authorization: Bearer {token}"))])?.into_iter().next().unwrap_or_default();
    if let Some(e) = why(&got) {
        return Err(e);
    }
    Ok(got["items"].as_array().into_iter().flatten().map(|e| json!({"id": e["id"], "text": e["summary"].as_str().unwrap_or("Busy"), "at": e["start"]["dateTime"], "day": e["start"]["date"], "link": e["hangoutLink"]})).collect())
}

fn mail(token: &str) -> Result<Vec<Value>, String> {
    let (root, key) = (base("https://gmail.googleapis.com") + "/gmail/v1/users/me/messages", format!("Authorization: Bearer {token}"));
    let got = curl(&[("url", format!("{root}?labelIds=INBOX&maxResults=12")), ("header", key.clone())])?.into_iter().next().unwrap_or_default();
    if let Some(e) = why(&got) {
        return Err(e);
    }
    let ids: Vec<&str> = got["messages"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str()).filter(|id| id.chars().all(|c| c.is_ascii_alphanumeric())).collect();
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let mut lines = vec![("header", key)];
    lines.extend(ids.iter().map(|id| ("url", format!("{root}/{id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject"))));
    Ok(curl(&lines)?.iter().filter(|m| m["id"].is_string()).map(|m| {
        let head = |name: &str| m["payload"]["headers"].as_array().into_iter().flatten().find(|h| h["name"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name))).and_then(|h| h["value"].as_str()).unwrap_or_default().to_string();
        let from = head("From");
        let who = from.rsplit_once('<').map_or(from.as_str(), |p| p.0).trim().trim_matches('"').to_string();
        json!({"id": m["id"], "app": "gmail", "who": if who.is_empty() { from } else { who }, "text": head("Subject"), "unread": m["labelIds"].as_array().is_some_and(|l| l.iter().any(|l| l == "UNREAD")), "at": m["internalDate"].as_str().and_then(|d| d.parse::<i64>().ok())})
    }).collect())
}

/// Everything of every account at once. What fails is null, so the page can keep what it had.
pub fn news(from: &str, to: &str) -> Value {
    let read = |account: &Value| {
        let token = match token(account) {
            Ok(token) => token,
            Err(e) => return json!({"key": account["key"], "email": account["email"], "trouble": e}),
        };
        let (days, letters, email) = std::thread::scope(|s| {
            let days = s.spawn(|| events(&token, from, to));
            let email = account["email"].as_str().filter(|e| !e.is_empty()).map(str::to_owned).or_else(|| {
                let found = address(&token)?;
                let _ = change(|all| all.iter_mut().filter(|a| a["key"] == account["key"]).for_each(|a| a["email"] = json!(found)));
                Some(found)
            });
            (days.join().unwrap_or_else(|_| Err("The calendar failed.".into())), mail(&token), email)
        });
        let trouble = days.as_ref().err().or(letters.as_ref().err()).cloned();
        json!({"key": account["key"], "email": email, "events": days.ok(), "mail": letters.ok(), "trouble": trouble})
    };
    let all = saved();
    std::thread::scope(|s| {
        let jobs: Vec<_> = all.iter().map(|a| s.spawn(move || read(a))).collect();
        Value::Array(jobs.into_iter().filter_map(|j| j.join().ok()).collect())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_what_google_expects() {
        // The example of RFC 7636.
        assert_eq!(base64url(&Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        assert_eq!(escape("a b/c"), "a%20b%2Fc");
        assert_eq!(unescape("4%2F0Ab%zz%"), "4/0Ab%zz%");
    }

    #[test]
    fn locks_the_key_away() {
        let locked = seal(b"secret words", true).unwrap();
        assert!(!locked.windows(6).any(|w| w == b"secret") && seal(&locked, false).unwrap() == b"secret words");
    }
}
