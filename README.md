# Buddy Island

A small island at the top of the Windows desktop. It shows when an AI coding agent needs you, lets you allow or deny what it wants to do, and keeps a few everyday tools one click away. Free, with no account, ads or tracking.

![CI](https://github.com/RatnaSubhash/Buddy-Island/actions/workflows/ci.yml/badge.svg)

<p>
  <img src="docs/request.png" width="49%" alt="Claude wants to run git push --force. Buddy marks it High risk, says why, and offers Deny, Decide there, Explain and Allow once.">
  <img src="docs/home.png" width="49%" alt="The Home page with three round dials: music, agents and a focus timer.">
</p>

At rest it is only this: <img src="docs/working.png" height="28" alt="The resting island: Buddy's face, the time, and a dot that says Working.">

## What it does

**AI agents** (Claude Code, Codex, Antigravity)
- Shows each permission request with the exact command or change, a risk level and the reason for it.
- **Allow once**, **Deny**, or **Decide there** to answer in the agent's own window.
- Shows whether an agent is working, finished or asking you something.
- A task queue: when an agent finishes, it gets the next task. It waits if the agent asked you a question.
- Undo for file changes you approved in Buddy.

**Ask**
- It does things: "play bindaas on youtube", "open vtop.vit.ac.in on chrome", "open spotify", "search flights to Goa", or two at once: "open chrome and play bindaas". Save short names for websites, and then "open vtop" is enough.
- Your PC: "turn on Bluetooth", "lower the brightness", "mute", "lock my PC". Turning Wi-Fi or Bluetooth off asks first.
- WhatsApp: "message Mum saying I'll be late" opens the chat with the text in it. You read it and press send. If WhatsApp is already open, in its app or in a tab of Chrome, Edge or Brave, Buddy uses that one.
- It answers questions: type or talk. Answers come from ChatGPT through your own Codex sign-in, from Wikipedia with a local model, or from the local model alone.
- Ask about a part of your screen, get notes from a PDF, Word, PowerPoint or text file, translate, or check spelling.

**Every day**
- Calls and texts from Phone Link, and WhatsApp and Instagram in the app or the browser, whichever you choose.
- Calendar with plain dates ("every weekday 9:15 Stand-up"), notes, tasks, clipboard, file tray, focus timer and focus guard, music, calculator, clocks, PC health, window snapping.
- Google Calendar and mail subjects, read-only, through your own free Google key.
- Home as round dials, a big clock, colour tiles or every app at once, with widgets you can move, add and recolour.
- Black, or frosted glass in four levels. Agent requests always stay on solid black, so a command is easy to read.
- Buddy's look, the widgets, the size, the pages and what the folded island shows are all yours to change.
- The first start is six short steps in the island itself. You can skip them, or see them again from Settings, About.

<p>
  <img src="docs/ask.png" width="32%" alt="The Ask page answering why the sky is blue.">
  <img src="docs/queue.png" width="32%" alt="The task queue with two tasks waiting for Claude.">
  <img src="docs/calendar.png" width="32%" alt="The calendar with three coming events.">
</p>

## Safety

- **The risk check is plain Rust rules, not AI** ([`core/src/risk.rs`](core/src/risk.rs)). A command it doesn't know is High risk, never Low. So is anything that hides a command inside another, or touches secrets or system files.
- The local model can explain a request. It can't approve one or change its risk level. Your voice can't approve one either.
- "Always allow" is only offered for the exact same command in the same folder, and never for High risk.
- What Ask can do is a short fixed list: play, open a website or an app from the Start menu, search, a few switches of the PC, and a WhatsApp text that you send yourself. It never runs commands, deletes, pays or types for you. For unclear words the local model may suggest one of these, and you click to agree.
- If Buddy is closed or hidden, the agent asks in its own window as usual.

The rules read text, so they can be fooled. They help you decide; they are not a sandbox.

## What leaves your PC

| What | Where it goes |
|---|---|
| Copied text, errors, files, your voice | Nowhere. They are handled on this PC. |
| Questions you ask with **Online** on | ChatGPT through your Codex sign-in, or Wikipedia |
| A picture of your screen | Nowhere, unless you choose ChatGPT for it |
| A WhatsApp message you dictate | To WhatsApp, where you press send. Saved numbers stay on this PC. |
| Google Calendar and mail subjects | From Google straight to your PC, if you connect it |
| Song name | LRCLIB, if you turn lyrics on |
| A song or video you ask it to play | YouTube's search, or Spotify if you say so |
| Currency rates | Fetched from Frankfurter |

## Install

You need Windows 11. Download `Buddy-Island-1.1.0-setup.exe` from [Releases](https://github.com/RatnaSubhash/Buddy-Island/releases) (2.6 MB) and open it. It installs only for you, without an administrator, and Buddy opens with a short welcome.

The setup isn't signed, because a certificate costs money. Windows may say it doesn't know the publisher: choose **More info**, then **Run anyway**. If Smart App Control is on, Windows can block it completely. You can check the download against the `.sha256` file next to it.

To connect an agent, open **Agents** and press **Connect**. Codex also asks you to trust the new hook in its own settings.

- **Update:** run the newer setup. Your notes, settings and agent connections stay.
- **Remove:** Windows Settings, Apps, Installed apps. This also takes Buddy out of the agents' settings, and asks whether to delete your notes.

`Ctrl+Alt+B` opens the island and `Ctrl+Alt+H` hides it completely.

## Build it yourself

You need [Rust](https://rustup.rs) and the Visual Studio C++ build tools.

```powershell
git clone https://github.com/RatnaSubhash/Buddy-Island
cd Buddy-Island
cargo build --release
.\target\release\buddy-island.exe
```

Keep `buddy-hook.exe` in the same folder as `buddy-island.exe`: it carries requests from the agent to the island. `node installer/build.mjs` makes the setup file, with the free [NSIS](https://nsis.sourceforge.io).

Optional extras are downloaded only when you ask for them. Playing, opening, searching, PC controls, messages, reminders and everything about the agents work without any of them. Questions need either a signed-in Codex or Ollama; Explain, Translate, Summarize, Spelling, notes from files and "Did you mean" need Ollama.

| Extra | Size | Uses |
|---|---|---|
| Local answers | 4.9 GB | [Ollama](https://ollama.com), then `ollama pull llama3.1:8b` |
| Reading pictures | 3.3 GB | Ollama with `qwen3-vl:4b-instruct` |
| Talking to Buddy | 70 MB | whisper.cpp |
| Buddy's voice | 46 MB | sherpa-onnx with a Piper voice |

## How it is built

| Part | Job |
|---|---|
| [`core`](core) | The risk check, and what each agent's messages mean |
| [`bridge`](bridge) | `buddy-hook.exe`, a tiny program the agent runs. It talks to the island over a named pipe |
| [`app`](app) | The window and everything that touches Windows (Rust, Tauri) |
| [`ui`](ui) | The pages, in plain HTML, CSS and JavaScript |
| [`installer`](installer) | The setup file |

On my laptop a request appears about 20 ms after the agent sends it, and Buddy uses about 180 MB of memory at rest.

## Tests

```powershell
cargo test --release
node tests/words.cjs

# The desktop tests look for the build in this folder
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\BuddyIsland-build"
cargo build --release
node tests/island.mjs C:\some\empty\folder
```

CI runs the first two and a build. The other files in [`tests`](tests) start a separate copy of Buddy on a real desktop, click through its pages and send it real hook messages, with stand-ins for Google and the models. They need a signed-in Windows desktop, so they run on my PC and not in CI.

## Limits

- Windows 11 only.
- Claude Code needs a paid Claude plan. Buddy itself is free.
- In a mode where the agent never asks, there is nothing for Buddy to show.
- WhatsApp, Instagram and Phone Link replies open the real app, because there is no official way to send them from here.
- To tell calls and texts from other phone notifications, Buddy looks up the sender name in a Windows list that isn't documented. If Windows changes it, the Phone page stays empty.
- Noticing that you answered in Claude Code's own window relies on a log format that isn't documented and may change.
- YouTube has no free official way to look up a video, so Buddy reads the first results of its search page. If that page changes, the search opens instead.
- Your browser may block a video from starting by itself; then press play there.
- Not yet tested in daily use: Antigravity, the camera mirror, and call detection.

## Credits

[Tauri](https://tauri.app), [whisper.cpp](https://github.com/ggml-org/whisper.cpp), [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), [Piper](https://github.com/rhasspy/piper) and its "norman" voice, [espeak-ng](https://github.com/espeak-ng/espeak-ng), [Ollama](https://ollama.com), [Qwen3-VL](https://github.com/QwenLM/Qwen3-VL), the [`drag`](https://crates.io/crates/drag) crate, and the [Onest](https://fonts.google.com/specimen/Onest) font (SIL Open Font License, [text](ui/onest-license.txt)). Exchange rates come from [Frankfurter](https://frankfurter.dev) and lyrics from [LRCLIB](https://lrclib.net).

## Licence

[MIT](LICENSE)
