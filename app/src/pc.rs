//! The few switches of the PC that Ask can turn: Bluetooth, Wi-Fi, brightness, sound and the lock screen.
use std::{fs::File, os::windows::io::AsRawHandle};
use windows::{
    Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState},
    Win32::{Foundation::HANDLE, System::{IO::DeviceIoControl, Shutdown::LockWorkStation}},
};

use crate::acts::tried;

pub fn radio(kind: &str, on: bool) -> Result<(), String> {
    let (which, name) = match kind {
        "bluetooth" => (RadioKind::Bluetooth, "Bluetooth"),
        "wifi" => (RadioKind::WiFi, "Wi-Fi"),
        _ => return Err("Buddy doesn't know that switch.".into()),
    };
    if tried(&format!("{kind} {on}")) {
        return Ok(());
    }
    let change = || -> windows::core::Result<Option<bool>> {
        if Radio::RequestAccessAsync()?.join()? != RadioAccessStatus::Allowed {
            return Ok(Some(false));
        }
        let (mut found, mut done) = (false, true);
        for one in Radio::GetRadiosAsync()?.join()? {
            if one.Kind()? == which {
                found = true;
                done &= one.SetStateAsync(if on { RadioState::On } else { RadioState::Off })?.join()? == RadioAccessStatus::Allowed;
            }
        }
        Ok(found.then_some(done))
    };
    match change().map_err(|e| e.message())? {
        Some(true) => Ok(()),
        Some(false) => Err(format!("Windows didn't let Buddy switch {name}.")),
        None => Err(format!("This PC has no {name}, or it is switched off with a key.")),
    }
}

const LEVELS: u32 = 0x23_0494;
const READ: u32 = 0x23_0498;
const WRITE: u32 = 0x23_049C;

fn screen(code: u32, give: &[u8], take: &mut [u8]) -> Option<usize> {
    let lcd = File::open("\\\\.\\LCD").ok()?;
    let mut size = 0;
    unsafe {
        DeviceIoControl(HANDLE(lcd.as_raw_handle()), code, (!give.is_empty()).then_some(give.as_ptr().cast()), give.len() as u32, (!take.is_empty()).then_some(take.as_mut_ptr().cast()), take.len() as u32, Some(&mut size), None).ok()?;
    }
    Some(size as usize)
}

/// The screen may only know some levels, and all the way down could leave it black.
fn nearest(levels: &[u8], want: i32) -> Option<u8> {
    let want = want.clamp(5, 100);
    levels.iter().copied().filter(|l| *l >= 5).min_by_key(|l| (i32::from(*l) - want).abs())
}

/// Brightness of the laptop's own screen, 0 to 100. With a value it changes that first.
pub fn brightness(set: Option<i32>) -> Result<u8, String> {
    if std::env::var_os("BUDDY_DATA").is_some() {
        if let Some(v) = set { tried(&format!("brightness {v}")); }
        return Ok(set.unwrap_or(60).clamp(5, 100) as u8);
    }
    const NONE: &str = "Buddy can only change the brightness of a laptop's own screen.";
    if let Some(want) = set {
        let mut all = [0u8; 256];
        let size = screen(LEVELS, &[], &mut all).ok_or(NONE)?;
        let level = nearest(&all[..size.min(256)], want).ok_or(NONE)?;
        // 3: on battery and on the charger.
        screen(WRITE, &[3, level, level], &mut []).ok_or("The screen didn't take that brightness.")?;
        return Ok(level);
    }
    let mut now = [0u8; 3];
    screen(READ, &[], &mut now).ok_or(NONE)?;
    Ok(if now[0] == 1 { now[2] } else { now[1] })
}

pub fn lock() -> Result<(), String> {
    if tried("lock") { return Ok(()); }
    unsafe { LockWorkStation() }.map_err(|e| e.message())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_all_the_way_down() {
        let all: Vec<u8> = (0..=100).collect();
        assert_eq!([nearest(&all, 0), nearest(&all, -20), nearest(&all, 42), nearest(&all, 300)], [Some(5), Some(5), Some(42), Some(100)]);
        assert_eq!((nearest(&[0, 25, 50, 75, 100], 60), nearest(&[], 60)), (Some(50), None));
    }

    /// Reads the real screen and writes the same level back: `cargo test really_reads -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn really_reads_and_keeps() {
        let now = brightness(None).unwrap();
        assert_eq!(brightness(Some(now.into())).unwrap(), now.max(5));
        let kinds: Vec<_> = Radio::GetRadiosAsync().unwrap().join().unwrap().into_iter().map(|r| (r.Kind().unwrap().0, r.State().unwrap().0)).collect();
        println!("brightness {now}, radios {kinds:?}, access {:?}", Radio::RequestAccessAsync().unwrap().join().unwrap().0);
    }
}
