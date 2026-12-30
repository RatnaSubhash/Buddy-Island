//! Buddy's own voice: deep, with bass. A natural voice (Piper, run by sherpa-onnx) once the user
//! has downloaded it, and until then the voice built into Windows. Both speak on this PC.
use crate::{engine, get::{self, Part}};
use std::{
    f32::consts::TAU,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
use windows::{
    Media::SpeechSynthesis::{SpeechSynthesizer, VoiceGender},
    Storage::Streams::DataReader,
    core::{HSTRING, Result as Win},
};

const ENGINE: &str = "sherpa-onnx-v1.13.8-win-x64-shared-MT-Release";
const VOICE: &str = "vits-piper-en_US-norman-medium-int8";
const PARTS: [Part; 2] = [
    Part { from: "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-win-x64-shared-MT-Release.tar.bz2", name: "engine.tar.bz2", size: 24_805_859, print: "6dffdc715a4465b989446a6105265d2cb345e7101591a17d35534b6758f6e8df", holds: Some("sherpa-onnx-v1.13.8-win-x64-shared-MT-Release\\bin\\sherpa-onnx-offline-tts.exe") },
    Part { from: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-norman-medium-int8.tar.bz2", name: "voice.tar.bz2", size: 20_987_233, print: "cb481a514bc213ccf3899391c0f27fdcc4e4b814ec30496f28089a027b5aa01b", holds: Some("vits-piper-en_US-norman-medium-int8\\tokens.txt") },
];

fn dir() -> PathBuf {
    std::env::var_os("BUDDY_SPEAK").map_or_else(|| buddy_core::data_dir().join("speak"), PathBuf::from)
}

pub fn ready() -> bool {
    get::ready(&dir(), &PARTS)
}

pub fn fetch(tell: impl Fn(u64)) -> Result<(), String> {
    get::fetch(&dir(), &PARTS, tell)
}

pub fn drop_files() -> Result<(), String> {
    engine::close();
    get::drop(&dir())
}

/// How much deeper than the voice itself: (pitch and body, bass in dB).
fn depth(name: &str) -> (f32, f32) {
    match name {
        "Natural" => (1., 0.),
        "Very deep" => (0.76, 10.),
        _ => (0.86, 8.),
    }
}

/// Finds the sound inside a file: (samples per second, samples).
fn open(file: &[u8]) -> Option<(u32, Vec<f32>)> {
    let word = |at: usize| Some(u32::from_le_bytes(file.get(at..at + 4)?.try_into().ok()?));
    let (mut at, mut rate) = (12, 0);
    loop {
        let size = word(at + 4)? as usize;
        match file.get(at..at + 4)? {
            b"fmt " => rate = word(at + 12)?,
            b"data" => {
                let data = file.get(at + 8..(at + 8 + size).min(file.len()))?;
                return (rate > 0).then(|| (rate, data.chunks_exact(2).map(|b| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32768.).collect()));
            }
            _ => {}
        }
        at += 8 + size + size % 2;
    }
}

/// Turns up everything below `at` hertz (a standard low shelf).
fn bass(sound: &mut [f32], rate: f32, at: f32, db: f32) {
    let a = 10f32.powf(db / 40.);
    let (sin, cos) = (TAU * at / rate).sin_cos();
    let (root, m, p) = (2. * a.sqrt() * sin / 2. * 2f32.sqrt(), a - 1., a + 1.);
    let a0 = p + m * cos + root;
    let b = [a * (p - m * cos + root) / a0, 2. * a * (m - p * cos) / a0, a * (p - m * cos - root) / a0];
    let c = [-2. * (m + p * cos) / a0, (p + m * cos - root) / a0];
    let (mut x, mut y) = ([0f32; 2], [0f32; 2]);
    for s in sound {
        let out = b[0] * *s + b[1] * x[0] + b[2] * x[1] - c[0] * y[0] - c[1] * y[1];
        (x, y) = ([*s, x[0]], [out, y[0]]);
        *s = out;
    }
}

/// Played slower, the voice drops and its body grows; it was spoken faster to make up for that.
fn deepen(sound: &[f32], rate: u32, name: &str) -> Vec<u8> {
    let (pitch, db) = depth(name);
    let long = (sound.len() as f32 / pitch) as usize;
    let mut out: Vec<f32> = (0..long).map(|i| {
        let at = i as f32 * pitch;
        let (n, part) = (at as usize, at.fract());
        let get = |i: usize| sound.get(i).copied().unwrap_or(0.);
        get(n) * (1. - part) + get(n + 1) * part
    }).collect();
    let level = |s: &[f32]| s.iter().fold(0f32, |m, v| m.max(v.abs())).max(0.001);
    if db > 0. {
        bass(&mut out, rate as f32, 170., db);
        let top = level(&out);
        // A little warmth: small speakers can't play the lowest notes, but they can play their overtones.
        out.iter_mut().for_each(|v| *v = (*v / top * 1.7).tanh());
    }
    let top = level(&out);
    // Sleeping speakers miss the start of a sound, so a hum too soft to hear wakes them.
    let wake = (0..rate / 3).map(|i| 0.0006 * (TAU * 60. * i as f32 / rate as f32).sin());
    wake.chain(out.into_iter().map(|v| v / top * 0.8)).flat_map(|v| ((v * 32767.) as i16).to_le_bytes()).collect()
}

fn natural(text: &str, speed: f32) -> Option<Vec<u8>> {
    let file = dir().join(format!("say-{}.wav", TURN.load(Ordering::Relaxed)));
    let done = engine::say(&dir().join(ENGINE), &dir().join(VOICE), text, speed, &file);
    let sound = std::fs::read(&file).ok();
    let _ = std::fs::remove_file(&file);
    if done { sound } else { None }
}

/// Buddy will probably speak soon, so the voice gets loaded now.
pub fn warm() {
    if ready() {
        engine::warm(&dir().join(ENGINE), &dir().join(VOICE));
    }
}

fn windows_voice(text: &str, speed: f32) -> Win<Vec<u8>> {
    let voice = SpeechSynthesizer::new()?;
    for v in SpeechSynthesizer::AllVoices()? {
        if v.Gender()? == VoiceGender::Male && v.Language()?.to_string().starts_with("en") {
            voice.SetVoice(&v)?;
            break;
        }
    }
    voice.Options()?.SetSpeakingRate(f64::from(1. / speed))?;
    let stream = voice.SynthesizeTextToStreamAsync(&HSTRING::from(text))?.join()?;
    let reader = DataReader::CreateDataReader(&stream)?;
    let size = stream.Size()? as u32;
    reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

/// Only plain words: marks that make no sense aloud are left out, and long answers are cut at a sentence.
fn plain(text: &str) -> String {
    let words = text.replace(['`', '*', '_', '#', '<', '>', '|', '{', '}', '\\'], " ").split_whitespace().collect::<Vec<_>>().join(" ");
    let words = words.trim_start_matches('-').trim();
    if words.chars().count() <= 600 {
        return words.into();
    }
    let cut: String = words.chars().take(600).collect();
    cut.rfind(['.', '!', '?']).map_or(cut.clone(), |i| cut[..=i].to_string())
}

/// The finished sound file.
fn sound(text: &str, deep: &str) -> Result<Vec<u8>, String> {
    // Spoken this much faster, so it isn't slow after being lowered; a deep voice may take its time.
    let speed = depth(deep).0.powf(0.8);
    let file = if ready() { natural(text, speed) } else { None };
    let file = match file {
        Some(file) => file,
        None => windows_voice(text, speed).map_err(|e| e.message())?,
    };
    let (rate, samples) = open(&file).ok_or("The voice gave no sound.")?;
    Ok(crate::chime::file(rate, &deepen(&samples, rate, deep)))
}

/// Counts what was asked for, so a newer sentence replaces an older one.
static TURN: AtomicU64 = AtomicU64::new(0);

/// Speaks and returns when it is over. With `save` it only writes the sound to a file.
pub fn say(text: &str, deep: &str, save: Option<PathBuf>) -> Result<(), String> {
    let (text, mine) = (plain(text), TURN.fetch_add(1, Ordering::Relaxed) + 1);
    if text.is_empty() {
        return Ok(());
    }
    let file = sound(&text, deep)?;
    if let Some(save) = save {
        return std::fs::write(save, file).map_err(|e| e.to_string());
    }
    if TURN.load(Ordering::Relaxed) == mine { crate::chime::sound(&file) } else { Ok(()) }
}

pub fn hush() {
    TURN.fetch_add(1, Ordering::Relaxed);
    crate::chime::hush();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(hz: f32) -> Vec<f32> {
        (0..22_050).map(|i| 0.3 * (TAU * hz * i as f32 / 22_050.).sin()).collect()
    }
    fn strength(s: &[f32], hz: f32) -> f32 {
        let (mut a, mut b) = (0., 0.);
        for (i, v) in s.iter().enumerate() {
            let t = TAU * hz * i as f32 / 22_050.;
            a += v * t.cos();
            b += v * t.sin();
        }
        (a * a + b * b).sqrt() / s.len() as f32
    }

    #[test]
    fn lowers_and_adds_bass() {
        let bytes = deepen(&tone(200.), 22_050, "Deep");
        let (rate, out) = open(&crate::chime::file(22_050, &bytes)).unwrap();
        assert!(rate == 22_050 && strength(&out[8_000..], 172.) > 8. * strength(&out[8_000..], 200.));
        let (mut low, mut high) = (tone(80.), tone(2_000.));
        bass(&mut low, 22_050., 170., 8.);
        bass(&mut high, 22_050., 170., 8.);
        let gain = |s: &[f32], hz: f32| 20. * (strength(&s[4_000..], hz) / strength(&tone(hz)[4_000..], hz)).log10();
        assert!((6. ..8.5).contains(&gain(&low, 80.)) && gain(&high, 2_000.).abs() < 0.5, "{} {}", gain(&low, 80.), gain(&high, 2_000.));
    }

    #[test]
    fn says_only_words() {
        assert_eq!(plain("- Use `npm test` *now*"), "Use npm test now");
        assert!(plain(&"A sentence here. ".repeat(80)).len() <= 600 && plain(&"A sentence here. ".repeat(80)).ends_with('.'));
    }

    #[test]
    fn windows_can_always_speak() {
        assert!(open(&windows_voice("Hello there", 0.9).unwrap()).unwrap().1.len() > 8_000);
    }
}
