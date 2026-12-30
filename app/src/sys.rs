//! The parts of Windows the everyday tools need: volume, music, PC health, clipboard and files.
use serde_json::{Value, json};
use std::{collections::HashMap, path::Path, sync::Mutex, thread, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter};
use windows::{
    Media::Control::{GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Sessions, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Playback},
    Networking::Connectivity::{NetworkConnectivityLevel, NetworkInformation},
    Storage::Streams::DataReader,
    Win32::{
        Foundation::{CloseHandle, FILETIME},
        Media::Audio::{Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender},
        Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives},
        System::{
            Com::{CLSCTX_ALL, CoCreateInstance},
            DataExchange::{GetClipboardSequenceNumber, IsClipboardFormatAvailable, RegisterClipboardFormatW},
            Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS},
            SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
            Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS},
            ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX},
            Threading::{GetProcessTimes, GetSystemTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
        },
    },
    core::{HSTRING, Result, w},
};

fn speaker() -> Result<IAudioEndpointVolume> {
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        all.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)
    }
}

/// Volume from 0 to 100. With a value it changes the volume first.
pub fn volume(set: Option<f32>) -> Result<f32> {
    let speaker = speaker()?;
    unsafe {
        if let Some(v) = set {
            speaker.SetMasterVolumeLevelScalar(v.clamp(0., 100.) / 100., std::ptr::null())?;
        }
        Ok((speaker.GetMasterVolumeLevelScalar()? * 100.).round())
    }
}

pub fn mute(on: bool) -> Result<()> {
    unsafe { speaker()?.SetMute(on, std::ptr::null()) }
}

pub fn health() -> Value {
    static LAST: Mutex<(u64, u64)> = Mutex::new((0, 0));
    let n = |t: FILETIME| (u64::from(t.dwHighDateTime) << 32) | u64::from(t.dwLowDateTime);
    let (mut idle, mut kernel, mut user) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    let mut memory = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    let mut power = SYSTEM_POWER_STATUS::default();
    unsafe {
        let _ = GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user));
        let _ = GlobalMemoryStatusEx(&mut memory);
        let _ = GetSystemPowerStatus(&mut power);
    }
    // Kernel time already includes idle time.
    let (idle, all) = (n(idle), n(kernel) + n(user));
    let mut last = LAST.lock().unwrap();
    let (di, da) = (idle.saturating_sub(last.0), all.saturating_sub(last.1));
    let cpu = if last.1 == 0 || da == 0 { None } else { Some(100 - (di * 100 / da).min(100)) };
    *last = (idle, all);
    let disks = disks();
    let c = disks.iter().find(|d| d["name"] == "C").map_or(0, |d| d["used"].as_u64().unwrap_or(0));
    let gb = |b: u64| (b as f64 / (1u64 << 30) as f64 * 10.).round() / 10.;
    json!({
        "cpu": cpu, "memory": memory.dwMemoryLoad, "disk": c, "disks": disks,
        "used": gb(memory.ullTotalPhys - memory.ullAvailPhys), "total": gb(memory.ullTotalPhys), "left": (power.BatteryLifeTime != u32::MAX).then_some(power.BatteryLifeTime / 60),
        "battery": (power.BatteryLifePercent <= 100).then_some(power.BatteryLifePercent), "charging": power.ACLineStatus == 1,
    })
}

/// Every built-in or attached drive, but no network drives, which can hang.
fn disks() -> Vec<Value> {
    let found = unsafe { GetLogicalDrives() };
    (0..26u8).filter(|i| found >> i & 1 == 1).filter_map(|i| {
        let name = char::from(b'A' + i);
        let (root, mut free, mut size) = (HSTRING::from(format!("{name}:\\")), 0u64, 0u64);
        // 2 is a memory stick, 3 is a disk.
        if !(2..=3).contains(&unsafe { GetDriveTypeW(&root) }) || unsafe { GetDiskFreeSpaceExW(&root, None, Some(&mut size), Some(&mut free)) }.is_err() || size == 0 {
            return None;
        }
        Some(json!({"name": name.to_string(), "used": 100 - free * 100 / size, "free": free >> 30}))
    }).collect()
}

/// The programs that use the most, all their parts added up: name, memory in MB, share of the processor.
pub fn busiest() -> Vec<Value> {
    type Seen = HashMap<u32, (String, u64, u64)>;
    let look = || -> Seen {
        let mut all = Seen::new();
        let n = |t: FILETIME| (u64::from(t.dwHighDateTime) << 32) | u64::from(t.dwLowDateTime);
        unsafe {
            let Ok(list) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return all };
            let mut p = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut more = Process32FirstW(list, &mut p).is_ok();
            while more {
                if let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, p.th32ProcessID) {
                    let mut memory = PROCESS_MEMORY_COUNTERS_EX::default();
                    let (mut a, mut b, mut kernel, mut user) = Default::default();
                    let _ = GetProcessMemoryInfo(process, (&raw mut memory).cast(), size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32);
                    let _ = GetProcessTimes(process, &mut a, &mut b, &mut kernel, &mut user);
                    let _ = CloseHandle(process);
                    let name = String::from_utf16_lossy(&p.szExeFile).trim_end_matches('\0').trim_end_matches(".exe").to_string();
                    all.insert(p.th32ProcessID, (name, memory.PrivateUsage as u64 >> 20, n(kernel) + n(user)));
                }
                more = Process32NextW(list, &mut p).is_ok();
            }
            let _ = CloseHandle(list);
        }
        all
    };
    let (before, begun) = (look(), Instant::now());
    thread::sleep(Duration::from_millis(700));
    let after = look();
    let span = begun.elapsed().as_nanos() as f64 / 100. * thread::available_parallelism().map_or(1, |n| n.get()) as f64;
    let mut sum: HashMap<String, (u64, u64)> = HashMap::new();
    for (pid, (name, memory, time)) in after {
        let s = sum.entry(name).or_default();
        s.0 += memory;
        s.1 += before.get(&pid).map_or(0, |b| time.saturating_sub(b.2));
    }
    let mut list: Vec<_> = sum.into_iter().map(|(name, (memory, time))| (name, memory, (time as f64 / span * 100.).round() as u64)).collect();
    // A busy processor and a full memory both count.
    list.sort_by_key(|(_, memory, cpu)| std::cmp::Reverse(memory / 40 + cpu * 12));
    list.into_iter().take(4).map(|(name, memory, cpu)| json!({"name": name, "memory": memory, "cpu": cpu})).collect()
}

/// The connection as Windows sees it: "yes", "local" when there is no internet behind it, or "no".
pub fn network() -> Value {
    let read = || -> Result<Value> {
        let p = NetworkInformation::GetInternetConnectionProfile()?;
        let level = p.GetNetworkConnectivityLevel()?;
        let state = if level == NetworkConnectivityLevel::InternetAccess { "yes" } else if level == NetworkConnectivityLevel::None { "no" } else { "local" };
        let wifi = p.IsWlanConnectionProfile()?;
        let bars = if wifi { p.GetSignalBars().and_then(|b| b.Value()).ok() } else { None };
        Ok(json!({"state": state, "name": p.ProfileName()?.to_string(), "wifi": wifi, "bars": bars}))
    };
    // No profile at all means no connection.
    read().unwrap_or(json!({"state": "no", "name": "", "wifi": false}))
}

fn session() -> Result<Session> {
    Sessions::RequestAsync()?.join()?.GetCurrentSession()
}

fn cover(session: &Session) -> Result<Vec<u8>> {
    let stream = session.TryGetMediaPropertiesAsync()?.join()?.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()?.min(3 << 20) as u32;
    let reader = DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

/// What is playing in any app that tells Windows about it. `None` when nothing is.
pub fn music(known: &str) -> Option<Value> {
    let read = || -> Result<Value> {
        let s = session()?;
        let (about, line, state) = (s.TryGetMediaPropertiesAsync()?.join()?, s.GetTimelineProperties()?, s.GetPlaybackInfo()?.PlaybackStatus()?);
        let title = about.Title()?.to_string();
        let cover = if title == known { None } else { cover(&s).ok() };
        Ok(json!({"title": title, "artist": about.Artist()?.to_string(), "playing": state == Playback::Playing,
            "at": line.Position()?.Duration / 10_000_000, "length": line.EndTime()?.Duration / 10_000_000, "cover": cover}))
    };
    read().ok().filter(|m| m["title"] != "")
}

pub fn control(what: &str) -> Result<bool> {
    let s = session()?;
    match what {
        "next" => s.TrySkipNextAsync()?,
        "back" => s.TrySkipPreviousAsync()?,
        _ => s.TryTogglePlayPauseAsync()?,
    }
    .join()
}

pub fn sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

/// Tells the island about copied text. Text a password manager marks as private is never read.
pub fn watch_clipboard(app: AppHandle) {
    thread::spawn(move || {
        let private: Vec<u32> = unsafe {
            [w!("ExcludeClipboardContentFromMonitorProcessing"), w!("Clipboard Viewer Ignore")].iter().map(|f| RegisterClipboardFormatW(*f)).collect()
        };
        let mut last = sequence();
        loop {
            thread::sleep(Duration::from_millis(700));
            let seen = sequence();
            if seen == last {
                continue;
            }
            last = seen;
            let secret = private.iter().any(|f| unsafe { IsClipboardFormatAvailable(*f) }.is_ok());
            let text = if secret { None } else { arboard::Clipboard::new().and_then(|mut c| c.get_text()).ok() };
            if secret || text.as_ref().is_some_and(|t| t.len() <= 20_000 && !t.trim().is_empty()) {
                let _ = app.emit("copied", json!({"text": text, "secret": secret, "sequence": seen}));
            }
        }
    });
}

/// Empties the clipboard, but only if nothing else was copied since.
pub fn forget(seen: u32) -> std::result::Result<(), String> {
    if sequence() == seen { arboard::Clipboard::new().and_then(|mut c| c.clear()).map_err(|e| e.to_string()) } else { Ok(()) }
}

pub fn copy(text: Option<String>, files: Vec<String>) -> std::result::Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    let there: Vec<String> = files.into_iter().filter(|f| Path::new(f).exists()).collect();
    match text {
        Some(text) => clipboard.set_text(text),
        None if !there.is_empty() => clipboard.set().file_list(&there),
        _ => return Err("That file isn't there any more.".into()),
    }
    .map_err(|e| e.to_string())
}

/// Shows a file in Explorer. It never opens or runs it.
pub fn show(file: &str) -> std::result::Result<(), String> {
    use std::os::windows::process::CommandExt;
    if file.contains('"') || !Path::new(file).exists() {
        return Err("That file isn't there any more.".into());
    }
    std::process::Command::new("explorer").raw_arg(format!("/select,\"{file}\"")).spawn().map(|_| ()).map_err(|e| e.to_string())
}
