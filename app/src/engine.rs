//! The natural voice, kept ready in a small helper: Buddy's own program started with `--voice`.
//! Loading the voice takes seconds, so it stays loaded for a few minutes after the last sentence.
use crate::get::NO_WINDOW;
use libloading::Library;
use std::{
    ffi::{CStr, CString, c_char, c_void},
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    path::Path,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

/// Long enough for a conversation, short enough not to keep the memory all day.
const IDLE: Duration = Duration::from_secs(180);
/// Starts the helper's answers, so nothing the engine prints is taken for one.
const DONE: &str = "buddy:done";
const FAILED: &str = "buddy:failed";

struct Helper {
    child: Child,
    to: ChildStdin,
    from: BufReader<ChildStdout>,
}

impl Drop for Helper {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Helper {
    fn start(engine: &Path, voice: &Path) -> Option<Self> {
        let mut child = Command::new(std::env::current_exe().ok()?).arg("--voice").arg(engine).arg(voice)
            .creation_flags(NO_WINDOW).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
        let (to, from) = (child.stdin.take()?, BufReader::new(child.stdout.take()?));
        Some(Self { child, to, from })
    }

    /// `None` when the helper is gone, otherwise whether it worked.
    fn ask(&mut self, line: &str) -> Option<bool> {
        self.to.write_all(line.as_bytes()).and_then(|()| self.to.flush()).ok()?;
        loop {
            let mut answer = String::new();
            if self.from.read_line(&mut answer).ok()? == 0 {
                return None;
            }
            match answer.trim() {
                DONE => return Some(true),
                FAILED => return Some(false),
                _ => {}
            }
        }
    }
}

static HELPER: Mutex<Option<Helper>> = Mutex::new(None);

fn helper() -> MutexGuard<'static, Option<Helper>> {
    HELPER.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Gets the voice ready before it is needed.
pub fn warm(engine: &Path, voice: &Path) {
    let mut now = helper();
    if !now.as_mut().is_some_and(|h| matches!(h.child.try_wait(), Ok(None))) {
        *now = Helper::start(engine, voice);
    }
}

/// Writes the sentence to a sound file. `length` below 1 is faster.
pub fn say(engine: &Path, voice: &Path, text: &str, length: f32, file: &Path) -> bool {
    let line = format!("{length}\t{}\t{}\n", file.display(), text.replace(['\t', '\n', '\r', '\0'], " "));
    let mut now = helper();
    // The helper may just have closed itself, so a second one gets a chance.
    for _ in 0..2 {
        if now.is_none() {
            *now = Helper::start(engine, voice);
        }
        match now.as_mut().and_then(|h| h.ask(&line)) {
            Some(worked) => return worked,
            None => *now = None,
        }
    }
    false
}

/// Closes the helper, so its files can be removed.
pub fn close() {
    *helper() = None;
}

/// The engine's settings, exactly as v1.13.8 lays them out in its `c-api.h`.
#[repr(C)]
struct Settings {
    model: *const c_char,
    lexicon: *const c_char,
    tokens: *const c_char,
    data: *const c_char,
    noise: f32,
    noise_length: f32,
    length: f32,
    unused: *const c_char,
    threads: i32,
    debug: i32,
    provider: *const c_char,
    /// Six other kinds of voices, all left empty.
    others: [usize; 43],
    rules: *const c_char,
    sentences: i32,
    more_rules: *const c_char,
    silence: f32,
}

#[repr(C)]
struct Sound {
    samples: *const f32,
    n: i32,
    rate: i32,
}

type Create = unsafe extern "C" fn(*const Settings) -> *const c_void;
type Generate = unsafe extern "C" fn(*const c_void, *const c_char, i32, f32) -> *const Sound;
type Free = unsafe extern "C" fn(*const Sound);

/// What the helper does: one sentence per line, until Buddy closes or nothing came for a while.
pub fn run(engine: &Path, voice: &Path) -> Option<()> {
    static LAST: Mutex<Option<Instant>> = Mutex::new(None);
    let word = |p: &Path| CString::new(p.to_str()?).ok();
    let model = std::fs::read_dir(voice).ok()?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "onnx"))?;
    let (model, tokens, data) = (word(&model)?, word(&voice.join("tokens.txt"))?, word(&voice.join("espeak-ng-data"))?);
    // By full path and first, because Windows brings an older file of the same name.
    let _base = unsafe { Library::new(engine.join("lib\\onnxruntime.dll")) }.ok()?;
    let lib = unsafe { Library::new(engine.join("lib\\sherpa-onnx-c-api.dll")) }.ok()?;
    let (create, generate, free) = unsafe {
        (*lib.get::<Create>(b"SherpaOnnxCreateOfflineTts\0").ok()?, *lib.get::<Generate>(b"SherpaOnnxOfflineTtsGenerate\0").ok()?, *lib.get::<Free>(b"SherpaOnnxDestroyOfflineTtsGeneratedAudio\0").ok()?)
    };
    let none: &CStr = c"";
    let settings = Settings {
        model: model.as_ptr(), lexicon: none.as_ptr(), tokens: tokens.as_ptr(), data: data.as_ptr(),
        noise: 0.667, noise_length: 0.8, length: 1., unused: none.as_ptr(),
        threads: 4, debug: 0, provider: c"cpu".as_ptr(), others: [0; 43],
        rules: none.as_ptr(), sentences: 1, more_rules: none.as_ptr(), silence: 0.2,
    };
    let tts = unsafe { create(&settings) };
    if tts.is_null() {
        return None;
    }
    let touch = |at| *LAST.lock().unwrap_or_else(PoisonError::into_inner) = at;
    touch(Some(Instant::now()));
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(5));
        if LAST.lock().unwrap_or_else(PoisonError::into_inner).is_some_and(|t| t.elapsed() > IDLE) {
            std::process::exit(0);
        }
    });
    for line in std::io::stdin().lines() {
        touch(None); // busy
        let worked = line.ok().and_then(|line| {
            let mut parts = line.splitn(3, '\t');
            let (length, file, text) = (parts.next()?.parse::<f32>().ok()?, parts.next()?, CString::new(parts.next()?).ok()?);
            let sound = unsafe { generate(tts, text.as_ptr(), 0, 1. / length.clamp(0.3, 3.)).as_ref()? };
            let samples = if sound.samples.is_null() { &[] } else { unsafe { std::slice::from_raw_parts(sound.samples, sound.n.max(0) as usize) } };
            let bytes: Vec<u8> = samples.iter().flat_map(|v| ((v.clamp(-1., 1.) * 32767.) as i16).to_le_bytes()).collect();
            let rate = sound.rate as u32;
            unsafe { free(sound) };
            if bytes.is_empty() { None } else { std::fs::write(file, crate::chime::file(rate, &bytes)).ok() }
        });
        let mut out = std::io::stdout();
        writeln!(out, "{}", if worked.is_some() { DONE } else { FAILED }).and_then(|()| out.flush()).ok()?;
        touch(Some(Instant::now()));
    }
    Some(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn settings_match_the_engine() {
        // From c-api.h: vits 56, threads to provider 16, six others 344, the rest 32.
        assert_eq!(std::mem::size_of::<super::Settings>(), 56 + 16 + 344 + 32);
        assert_eq!(std::mem::offset_of!(super::Settings, threads), 56);
        assert_eq!(std::mem::offset_of!(super::Settings, rules), 56 + 16 + 344);
    }
}
