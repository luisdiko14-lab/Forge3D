use std::{
    collections::HashMap,
    io::{Read, Write},
    path::Path,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    thread,
};

use portable_pty::{native_pty_system, Child, ChildKiller, CommandBuilder, MasterPty, PtySize, PtySystem};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

static NEXT_TERMINAL_ID: AtomicU64 = AtomicU64::new(1);

pub struct TerminalManager {
    sessions: Mutex<HashMap<String, PtySession>>,
}

impl Default for TerminalManager {
    fn default() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
        }
    }
}

struct PtySession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TerminalOutput {
    session_id: String,
    data: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TerminalExit {
    session_id: String,
}

fn terminal_error(message: impl ToString) -> String {
    message.to_string()
}

#[tauri::command]
pub fn spawn_terminal(
    app: AppHandle,
    manager: State<'_, TerminalManager>,
    shell: String,
    cwd: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<String, String> {
    let (program, args): (&str, &[&str]) = match shell.as_str() {
        "powershell" => ("powershell.exe", &["-NoLogo"]),
        "cmd" => ("cmd.exe", &["/Q"]),
        "bash" => ("bash.exe", &["--login"]),
        _ => return Err("Unsupported shell. Choose PowerShell, Command Prompt, or Bash.".into()),
    };

    let working_directory = cwd
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| std::env::var("USERPROFILE").unwrap_or_else(|_| ".".into()));
    if !Path::new(&working_directory).is_dir() {
        return Err(format!("Terminal working directory does not exist: {working_directory}"));
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: rows.unwrap_or(28).clamp(5, 200),
            cols: cols.unwrap_or(100).clamp(20, 400),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(terminal_error)?;

    let mut command = CommandBuilder::new(program);
    command.args(args);
    command.cwd(&working_directory);
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");

    let child = pair.slave.spawn_command(command).map_err(terminal_error)?;
    drop(pair.slave);

    let reader = pair.master.try_clone_reader().map_err(terminal_error)?;
    let writer = pair.master.take_writer().map_err(terminal_error)?;
    let session_id = format!("terminal-{}", NEXT_TERMINAL_ID.fetch_add(1, Ordering::Relaxed));

    manager
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable".to_string())?
        .insert(
            session_id.clone(),
            PtySession {
                master: pair.master,
                writer,
                child,
            },
        );

    let output_app = app.clone();
    let output_id = session_id.clone();
    thread::Builder::new()
        .name(format!("studio-pty-{output_id}"))
        .spawn(move || {
            let mut reader = reader;
            let mut buffer = [0_u8; 8192];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => break,
                    Ok(count) => {
                        let event = TerminalOutput {
                            session_id: output_id.clone(),
                            data: String::from_utf8_lossy(&buffer[..count]).into_owned(),
                        };
                        if output_app.emit("terminal-output", event).is_err() {
                            break;
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(_) => break,
                }
            }
            let _ = output_app.emit(
                "terminal-exit",
                TerminalExit {
                    session_id: output_id,
                },
            );
        })
        .map_err(terminal_error)?;

    Ok(session_id)
}

#[tauri::command]
pub fn write_terminal(
    manager: State<'_, TerminalManager>,
    session_id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = manager
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable".to_string())?;
    let session = sessions
        .get_mut(&session_id)
        .ok_or_else(|| format!("Terminal session not found: {session_id}"))?;
    session.writer.write_all(data.as_bytes()).map_err(terminal_error)?;
    session.writer.flush().map_err(terminal_error)
}

#[tauri::command]
pub fn resize_terminal(
    manager: State<'_, TerminalManager>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let sessions = manager
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable".to_string())?;
    let session = sessions
        .get(&session_id)
        .ok_or_else(|| format!("Terminal session not found: {session_id}"))?;
    session
        .master
        .resize(PtySize {
            rows: rows.clamp(5, 200),
            cols: cols.clamp(20, 400),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(terminal_error)
}

#[tauri::command]
pub fn close_terminal(
    manager: State<'_, TerminalManager>,
    session_id: String,
) -> Result<(), String> {
    let mut sessions = manager
        .sessions
        .lock()
        .map_err(|_| "Terminal session registry is unavailable".to_string())?;
    if let Some(mut session) = sessions.remove(&session_id) {
        session.child.kill().map_err(terminal_error)?;
        let _ = session.child.wait();
    }
    Ok(())
}
