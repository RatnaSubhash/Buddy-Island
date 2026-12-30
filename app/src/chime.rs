//! Buddy's soft notes, played by Windows itself. The web view's own audio sometimes opens the
//! speakers too late, or plays into nothing without saying so.
use std::sync::atomic::{AtomicBool, Ordering};
use windows::{Win32::Media::Audio::{PlaySoundW, SND_MEMORY, SND_NODEFAULT, SND_SYNC}, core::PCWSTR};

const RATE: f32 = 48_000.;
/// Speakers that fell asleep miss the start of a sound, so a hum too soft to hear wakes them.
const WAKE: f32 = 0.35;

/// A sound file in memory from notes of (frequency, start in seconds).
fn wav(notes: &[(f32, f32)]) -> Vec<u8> {
    let end = notes.iter().map(|n| n.1).fold(0., f32::max) + WAKE + 0.8;
    let turn = std::f32::consts::TAU;
    let samples = (0..(end * RATE) as usize).flat_map(|i| {
        let now = i as f32 / RATE;
        let note = |&(pitch, start): &(f32, f32)| {
            let t = now - WAKE - start;
            if t < 0. { 0. } else { (t / 0.015).min(1.) * (-t * 7.).exp() * (turn * pitch * t).sin() * 0.3 }
        };
        let level = notes.iter().map(note).sum::<f32>() + 0.0006 * (turn * 60. * now).sin();
        ((level.clamp(-0.9, 0.9) * 32767.) as i16).to_le_bytes()
    });
    file(RATE as u32, &samples.collect::<Vec<u8>>())
}

/// A sound file in memory: plain 16-bit samples, one channel.
pub fn file(rate: u32, data: &[u8]) -> Vec<u8> {
    let size = data.len() as u32;
    let mut file = Vec::with_capacity(44 + data.len());
    file.extend(b"RIFF");
    file.extend((36 + size).to_le_bytes());
    file.extend(b"WAVEfmt ");
    file.extend(16u32.to_le_bytes());
    file.extend(1u16.to_le_bytes()); // plain samples
    file.extend(1u16.to_le_bytes()); // one channel
    file.extend(rate.to_le_bytes());
    file.extend((rate * 2).to_le_bytes());
    file.extend(2u16.to_le_bytes());
    file.extend(16u16.to_le_bytes());
    file.extend(b"data");
    file.extend(size.to_le_bytes());
    file.extend(data);
    file
}

/// Plays the notes and returns when they are over, so call it away from the window.
pub fn play(notes: &[(f32, f32)]) -> Result<(), String> {
    if notes.is_empty() || notes.len() > 8 || notes.iter().any(|n| !(40. ..=4000.).contains(&n.0) || !(0. ..=2.).contains(&n.1)) {
        return Err("Those notes can't be played.".into());
    }
    // Windows plays one of these at a time, and Buddy's words matter more than a chime.
    if SPEAKING.load(Ordering::Relaxed) { Ok(()) } else { now(&wav(notes)) }
}

static SPEAKING: AtomicBool = AtomicBool::new(false);

fn now(file: &[u8]) -> Result<(), String> {
    let ok = unsafe { PlaySoundW(PCWSTR(file.as_ptr().cast()), None, SND_MEMORY | SND_SYNC | SND_NODEFAULT) };
    if ok.as_bool() { Ok(()) } else { Err("Windows couldn't play the sound.".into()) }
}

/// Plays Buddy's voice and returns when it is over.
pub fn sound(file: &[u8]) -> Result<(), String> {
    SPEAKING.store(true, Ordering::Relaxed);
    let done = now(file);
    SPEAKING.store(false, Ordering::Relaxed);
    done
}

pub fn hush() {
    let _ = unsafe { PlaySoundW(PCWSTR::null(), None, SND_NODEFAULT) };
}

#[cfg(test)]
mod tests {
    #[test]
    fn makes_a_clean_sound_file() {
        let f = super::wav(&[(523., 0.), (784., 0.13)]);
        assert_eq!((&f[..4], u32::from_le_bytes(f[40..44].try_into().unwrap()) as usize), (&b"RIFF"[..], f.len() - 44));
        let s: Vec<i32> = f[44..].chunks(2).map(|b| i16::from_le_bytes([b[0], b[1]]).into()).collect();
        let top = |a: &[i32]| a.iter().map(|v| v.abs()).max().unwrap();
        assert!(top(&s[..16_000]) < 30 && (6_000..25_000).contains(&top(&s)) && top(&s[s.len() - 100..]) < 200);
        assert!(super::play(&[]).is_err() && super::play(&[(f32::NAN, 0.)]).is_err());
    }
}
