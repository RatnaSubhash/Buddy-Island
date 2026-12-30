//! Which part of Phone Link made an announcement. Windows tells apps only "Phone Link", for a text as well as for
//! a game on the phone. Its own list on this PC has the exact sender, under the same number. Only that name is
//! read, never what an announcement says. The list isn't documented: if it changes, Buddy shows nothing from the phone.
use std::{collections::HashMap, ffi::{CStr, CString, c_char, c_int, c_void}, ptr::null_mut, sync::Mutex};

type Open = unsafe extern "C" fn(*const c_char, *mut *mut c_void, c_int, *const c_char) -> c_int;
type Prepare = unsafe extern "C" fn(*mut c_void, *const c_char, c_int, *mut *mut c_void, *mut *const c_char) -> c_int;
type OnOne = unsafe extern "C" fn(*mut c_void) -> c_int;
type Wait = unsafe extern "C" fn(*mut c_void, c_int) -> c_int;
type Number = unsafe extern "C" fn(*mut c_void, c_int) -> i64;
type Text = unsafe extern "C" fn(*mut c_void, c_int) -> *const c_char;

const SENDERS: &CStr = c"select n.Id, h.PrimaryId from Notification n join NotificationHandler h on h.RecordId = n.HandlerId where n.Type = 'toast' and h.PrimaryId like 'Microsoft.YourPhone\\_%' escape '\\'";
const READ_ONLY: c_int = 1;
const ROW: c_int = 100;

fn read(file: &str) -> Result<HashMap<u32, String>, Box<dyn std::error::Error>> {
    let mut out = HashMap::new();
    // Windows' own copy of SQLite, so nothing has to be added to Buddy.
    unsafe {
        let lib = libloading::Library::new("C:\\Windows\\System32\\winsqlite3.dll")?;
        let (open, close) = (lib.get::<Open>(b"sqlite3_open_v2")?, lib.get::<OnOne>(b"sqlite3_close")?);
        let (prepare, step, finish) = (lib.get::<Prepare>(b"sqlite3_prepare_v2")?, lib.get::<OnOne>(b"sqlite3_step")?, lib.get::<OnOne>(b"sqlite3_finalize")?);
        let (number, text, wait) = (lib.get::<Number>(b"sqlite3_column_int64")?, lib.get::<Text>(b"sqlite3_column_text")?, lib.get::<Wait>(b"sqlite3_busy_timeout")?);
        let (mut db, mut rows, path) = (null_mut(), null_mut(), CString::new(file)?);
        let mut good = open(path.as_ptr(), &mut db, READ_ONLY, std::ptr::null()) == 0;
        if good {
            wait(db, 500);
            good = prepare(db, SENDERS.as_ptr(), -1, &mut rows, null_mut()) == 0;
        }
        while good && step(rows) == ROW {
            let name = text(rows, 1);
            if !name.is_null() {
                out.insert(number(rows, 0) as u32, CStr::from_ptr(name).to_string_lossy().into_owned());
            }
        }
        finish(rows);
        close(db);
        if !good {
            return Err("Windows' list couldn't be read".into());
        }
    }
    Ok(out)
}

/// The full sender name of one announcement. Remembered, so the list is only opened for a new one.
pub fn of(id: u32) -> Option<String> {
    static KNOWN: Mutex<Option<HashMap<u32, String>>> = Mutex::new(None);
    let mut known = KNOWN.lock().unwrap();
    if let Some(name) = known.as_ref().and_then(|k| k.get(&id)) {
        return Some(name.clone());
    }
    let file = format!("{}\\Microsoft\\Windows\\Notifications\\wpndatabase.db", std::env::var("LOCALAPPDATA").ok()?);
    *known = Some(read(&file).ok()?);
    known.as_ref()?.get(&id).cloned()
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_missing_list_is_no_crash() {
        assert!(super::read("C:\\nowhere\\none.db").is_err());
    }

    /// Reads the sender names on this PC: `cargo test reads_the_real_list -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn reads_the_real_list() {
        let file = format!("{}\\Microsoft\\Windows\\Notifications\\wpndatabase.db", std::env::var("LOCALAPPDATA").unwrap());
        println!("{:?}", super::read(&file).map(|m| m.into_iter().map(|(n, s)| (n, s.split('!').next_back().unwrap().to_string())).collect::<Vec<_>>()));
    }
}
