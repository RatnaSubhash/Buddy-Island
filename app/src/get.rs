//! Free parts that are too big to ship with Buddy, fetched once and only when the user presses the button.
use sha2::{Digest, Sha256};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::Duration,
};

/// A file whose fingerprint doesn't match is thrown away.
pub struct Part {
    pub from: &'static str,
    pub name: &'static str,
    pub size: u64,
    pub print: &'static str,
    /// For packed files: something inside that shows it was unpacked.
    pub holds: Option<&'static str>,
}

pub const NO_WINDOW: u32 = 0x0800_0000;

pub fn system(program: &str) -> Command {
    let mut c = Command::new(PathBuf::from(std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32").join(program));
    c.creation_flags(NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    c
}

fn there(dir: &Path, part: &Part) -> bool {
    dir.join(part.holds.unwrap_or(part.name)).exists()
}

pub fn ready(dir: &Path, parts: &[Part]) -> bool {
    parts.iter().all(|p| there(dir, p))
}

/// Downloads what is missing. `tell` hears how far it is, from 0 to 100.
pub fn fetch(dir: &Path, parts: &[Part], tell: impl Fn(u64)) -> Result<(), String> {
    static BUSY: Mutex<()> = Mutex::new(());
    let _one = BUSY.try_lock().map_err(|_| "Something is already downloading. Try again when it's done.")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let (all, mut before) = (parts.iter().map(|p| p.size).sum::<u64>(), 0);
    for part in parts {
        if !there(dir, part) {
            one(dir, part, |have| tell((before + have) * 100 / all))?;
        }
        before += part.size;
    }
    Ok(())
}

fn one(dir: &Path, part: &Part, tell: impl Fn(u64)) -> Result<(), String> {
    let (half, file) = (dir.join(format!("{}.part", part.name)), dir.join(part.name));
    if !file.exists() {
        let have = || fs::metadata(&half).map_or(0, |m| m.len());
        // Goes on where it stopped, also after Buddy was closed, until it stops moving.
        let mut stuck = 0;
        while have() < part.size && stuck < 4 {
            let at = have();
            let mut child = system("curl.exe").args(["-s", "-L", "-f", "--proto", "=https", "--connect-timeout", "20", "--speed-limit", "500", "--speed-time", "25", "-C", "-", "-o"]).arg(&half).arg(part.from).spawn().map_err(|e| e.to_string())?;
            while child.try_wait().map_err(|e| e.to_string())?.is_none() {
                std::thread::sleep(Duration::from_millis(400));
                tell(have());
            }
            stuck = if have() > at { 0 } else { stuck + 1 };
            std::thread::sleep(Duration::from_secs(stuck));
        }
        if have() < part.size {
            return Err("The download stopped. Press the button again and it goes on from here.".into());
        }
        let mut sum = Sha256::new();
        let whole = fs::File::open(&half).and_then(|mut f| std::io::copy(&mut f, &mut sum)).is_ok();
        if !whole || sum.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>() != part.print {
            let _ = fs::remove_file(&half);
            return Err("The download came through damaged, so Buddy threw it away. Try again.".into());
        }
        fs::rename(&half, &file).map_err(|e| e.to_string())?;
    }
    if part.holds.is_some() {
        let done = system("tar.exe").arg("-xf").arg(&file).arg("-C").arg(dir).status();
        if !done.is_ok_and(|s| s.success()) || !there(dir, part) {
            return Err("The download couldn't be unpacked.".into());
        }
        let _ = fs::remove_file(&file);
    }
    Ok(())
}

pub fn drop(dir: &Path) -> Result<(), String> {
    if dir.exists() { fs::remove_dir_all(dir).map_err(|e| e.to_string()) } else { Ok(()) }
}

pub fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len() * 4 / 3 + 4);
    for c in bytes.chunks(3) {
        let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..4 {
            out.push(if i <= c.len() { LETTERS[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    out
}

#[test]
fn writes_base64() {
    assert_eq!([base64(b"M"), base64(b"Ma"), base64(b"Man")], ["TQ==", "TWE=", "TWFu"]);
}
