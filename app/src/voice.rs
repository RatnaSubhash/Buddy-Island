//! Hold a key and talk. The microphone is open only while the key is held, the sound stays in
//! memory, and the words are worked out on this PC by whisper.cpp, a free program the user
//! downloads once from Settings or the Ask page.
use crate::get::{self, NO_WINDOW, Part};
use std::{
    fs,
    io::Write,
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Command, Stdio},
    sync::Mutex,
};
use windows::Win32::Media::Audio::{CALLBACK_NULL, HWAVEIN, WAVE_FORMAT_PCM, WAVE_MAPPER, WAVEFORMATEX, WAVEHDR, waveInAddBuffer, waveInClose, waveInOpen, waveInPrepareHeader, waveInReset, waveInStart, waveInUnprepareHeader};

const RATE: u32 = 16_000;
const LONGEST: usize = 60;

const PARTS: [Part; 2] = [
    Part { from: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip", name: "engine.zip", size: 9_168_428, print: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b", holds: Some("Release\\whisper-cli.exe") },
    Part { from: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.en-q5_1.bin", name: "words.bin", size: 59_721_011, print: "4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f", holds: None },
];

fn dir() -> PathBuf {
    std::env::var_os("BUDDY_VOICE").map_or_else(|| buddy_core::data_dir().join("voice"), PathBuf::from)
}

fn engine() -> PathBuf {
    dir().join("Release").join("whisper-cli.exe")
}

pub fn ready() -> bool {
    get::ready(&dir(), &PARTS)
}

pub fn fetch(tell: impl Fn(u64)) -> Result<(), String> {
    get::fetch(&dir(), &PARTS, tell)
}

/// Takes the downloaded files away again.
pub fn drop_files() -> Result<(), String> {
    get::drop(&dir())
}

struct Recording {
    mic: HWAVEIN,
    head: Box<WAVEHDR>,
    sound: Vec<u8>,
}
// Windows allows these handles on any thread, and the lock lets only one use them.
unsafe impl Send for Recording {}
static NOW: Mutex<Option<Recording>> = Mutex::new(None);

pub fn start() -> Result<(), String> {
    let mut now = NOW.lock().unwrap();
    if now.is_some() || std::env::var_os("BUDDY_MIC").is_some() {
        return Ok(());
    }
    let form = WAVEFORMATEX { wFormatTag: WAVE_FORMAT_PCM as u16, nChannels: 1, nSamplesPerSec: RATE, nAvgBytesPerSec: RATE * 2, nBlockAlign: 2, wBitsPerSample: 16, cbSize: 0 };
    let mut sound = vec![0u8; RATE as usize * 2 * LONGEST];
    let mut head = Box::new(WAVEHDR { lpData: windows::core::PSTR(sound.as_mut_ptr()), dwBufferLength: sound.len() as u32, ..Default::default() });
    let (mut mic, size) = (HWAVEIN::default(), size_of::<WAVEHDR>() as u32);
    unsafe {
        if waveInOpen(Some(&mut mic), WAVE_MAPPER, &form, None, None, CALLBACK_NULL) != 0 {
            return Err("Buddy can't use the microphone. Look in Windows Settings, Privacy, Microphone.".into());
        }
        if waveInPrepareHeader(mic, &mut *head, size) != 0 || waveInAddBuffer(mic, &mut *head, size) != 0 || waveInStart(mic) != 0 {
            waveInReset(mic);
            waveInUnprepareHeader(mic, &mut *head, size);
            waveInClose(mic);
            return Err("The microphone didn't start.".into());
        }
    }
    *now = Some(Recording { mic, head, sound });
    Ok(())
}

/// Closes the microphone and returns what it heard.
fn end() -> Vec<u8> {
    let Some(mut r) = NOW.lock().unwrap().take() else { return Vec::new() };
    unsafe {
        waveInReset(r.mic);
        waveInUnprepareHeader(r.mic, &mut *r.head, size_of::<WAVEHDR>() as u32);
        waveInClose(r.mic);
    }
    r.sound.truncate(r.head.dwBytesRecorded as usize);
    r.sound
}

pub fn cancel() {
    end();
}

/// Stops listening and returns the words, or nothing when nobody spoke.
pub fn stop() -> Result<String, String> {
    let sound = match std::env::var_os("BUDDY_MIC") {
        Some(file) => fs::read(file).map_err(|e| e.to_string())?.split_off(44),
        None => end(),
    };
    let loudest = sound.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs()).max().unwrap_or(0);
    if sound.len() < RATE as usize / 2 || loudest < 300 {
        return Ok(String::new());
    }
    words(&crate::chime::file(RATE, &sound))
}

fn words(wav: &[u8]) -> Result<String, String> {
    let threads = std::thread::available_parallelism().map_or(4, |n| (n.get() / 2).clamp(2, 8)).to_string();
    let mut child = Command::new(engine())
        .arg("-m").arg(dir().join("words.bin"))
        .args(["-f", "-", "-l", "en", "-nt", "-np", "-otxt", "-t", &threads])
        .creation_flags(NO_WINDOW).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_| "The speech program is missing. Download it again.")?;
    child.stdin.take().map(|mut i| i.write_all(wav)).transpose().map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err("The speech program stopped with an error.".into());
    }
    Ok(tidy(&String::from_utf8_lossy(&out.stdout)))
}

/// Leaves out notes about sounds, like [BLANK_AUDIO] or (music).
fn tidy(text: &str) -> String {
    let (mut out, mut depth) = (String::new(), 0);
    for c in text.chars() {
        match c {
            '[' | '(' => depth += 1,
            ']' | ')' => depth = (depth - 1).max(0),
            c if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    #[test]
    fn sound_notes_are_not_words() {
        assert_eq!(super::tidy(" [BLANK_AUDIO]\n"), "");
        assert_eq!(super::tidy("\n Add a task,\n (clicking) call Sam. "), "Add a task, call Sam.");
    }
}
