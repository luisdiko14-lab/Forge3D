use std::{
    collections::HashSet,
    io::{BufRead, BufReader},
    process::{Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::Duration,
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

#[derive(Clone)]
struct SdkPackage {
    id: &'static str,
    name: &'static str,
    override_args: Option<&'static str>,
}

fn package(sdk_id: &str) -> Result<SdkPackage, String> {
    let item = match sdk_id {
        "dotnet" => SdkPackage { id: "Microsoft.DotNet.SDK.10", name: ".NET 10 SDK", override_args: None },
        "python" => SdkPackage { id: "Python.Python.3.13", name: "Python 3", override_args: None },
        "node" => SdkPackage { id: "OpenJS.NodeJS.LTS", name: "Node.js LTS", override_args: None },
        "rust" => SdkPackage { id: "Rustlang.Rustup", name: "Rust toolchain (rustup + Cargo)", override_args: None },
        "git" => SdkPackage { id: "Git.Git", name: "Git", override_args: None },
        "cpp" => SdkPackage {
            id: "Microsoft.VisualStudio.2022.BuildTools",
            name: "Visual Studio C++ Build Tools",
            override_args: Some("--quiet --wait --norestart --nocache --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"),
        },
        _ => return Err(format!("Unknown SDK identifier: {sdk_id}")),
    };
    Ok(item)
}

#[derive(Default)]
pub struct SdkManager {
    active: Arc<Mutex<HashSet<String>>>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InstallProgress {
    sdk_id: String,
    name: String,
    stage: String,
    percent: Option<u8>,
    log: Option<String>,
    completed: bool,
    success: Option<bool>,
}

#[allow(clippy::too_many_arguments)] // Event payload fields are kept explicit at every call site.
fn emit_progress(
    app: &AppHandle,
    sdk_id: &str,
    name: &str,
    stage: &str,
    percent: Option<u8>,
    log: Option<String>,
    completed: bool,
    success: Option<bool>,
) {
    let _ = app.emit(
        "sdk-install-progress",
        InstallProgress {
            sdk_id: sdk_id.to_string(),
            name: name.to_string(),
            stage: stage.to_string(),
            percent,
            log,
            completed,
            success,
        },
    );
}

fn extract_percent(line: &str) -> Option<u8> {
    for token in line.split_whitespace() {
        let cleaned = token.trim_matches(|c: char| !c.is_ascii_digit());
        if token.contains('%') {
            if let Ok(value) = cleaned.parse::<u8>() {
                if value <= 100 {
                    return Some(value);
                }
            }
        }
    }
    None
}

fn stage_for_line(line: &str) -> &'static str {
    let lower = line.to_ascii_lowercase();
    if lower.contains("download") || lower.contains("downloading") {
        "Downloading"
    } else if lower.contains("install") || lower.contains("starting package") {
        "Installing"
    } else if lower.contains("hash") || lower.contains("verifying") {
        "Verifying"
    } else if lower.contains("upgrade") {
        "Updating"
    } else {
        "Working"
    }
}

fn refresh_process_path() -> Result<(), String> {
    #[cfg(windows)]
    {
        let output = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')",
            ])
            .output()
            .map_err(|error| format!("Could not refresh PATH: {error}"))?;
        if !output.status.success() {
            return Err("Windows did not return the updated PATH environment.".into());
        }
        let refreshed = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !refreshed.is_empty() {
            std::env::set_var("PATH", refreshed);
        }
    }
    Ok(())
}

fn run_install(app: AppHandle, sdk_id: String, item: SdkPackage) {
    emit_progress(&app, &sdk_id, item.name, "Preparing", None, Some("Checking Windows Package Manager…".into()), false, None);

    let mut command = Command::new("winget");
    command.args([
        "install",
        "--id",
        item.id,
        "--exact",
        "--silent",
        "--accept-source-agreements",
        "--accept-package-agreements",
        "--disable-interactivity",
    ]);
    if let Some(override_args) = item.override_args {
        command.args(["--override", override_args]);
    }
    command.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            emit_progress(
                &app,
                &sdk_id,
                item.name,
                "Failed",
                None,
                Some(format!("Unable to start winget: {error}. Install or update App Installer from Microsoft Store.")),
                true,
                Some(false),
            );
            return;
        }
    };

    let (sender, receiver) = mpsc::channel::<String>();
    if let Some(stdout) = child.stdout.take() {
        let tx = sender.clone();
        let _ = thread::Builder::new().name("studio-sdk-stdout".into()).spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let _ = tx.send(line);
            }
        });
    }
    if let Some(stderr) = child.stderr.take() {
        let tx = sender.clone();
        let _ = thread::Builder::new().name("studio-sdk-stderr".into()).spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                let _ = tx.send(line);
            }
        });
    }
    drop(sender);

    let mut exit_status = None;
    loop {
        match receiver.recv_timeout(Duration::from_millis(150)) {
            Ok(line) => {
                let percent = extract_percent(&line);
                emit_progress(&app, &sdk_id, item.name, stage_for_line(&line), percent, Some(line), false, None);
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                if let Ok(status) = child.wait() {
                    exit_status = Some(status);
                }
                break;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                match child.try_wait() {
                    Ok(Some(status)) => {
                        exit_status = Some(status);
                        while let Ok(line) = receiver.try_recv() {
                            let percent = extract_percent(&line);
                            emit_progress(&app, &sdk_id, item.name, stage_for_line(&line), percent, Some(line), false, None);
                        }
                        break;
                    }
                    Ok(None) => {}
                    Err(error) => {
                        emit_progress(&app, &sdk_id, item.name, "Failed", None, Some(format!("Installer process error: {error}")), true, Some(false));
                        return;
                    }
                }
            }
        }
    }

    let success = exit_status.as_ref().map(|status| status.success()).unwrap_or(false);
    if success {
        emit_progress(&app, &sdk_id, item.name, "Refreshing PATH", Some(100), Some("Installer completed. Refreshing this Studio process environment…".into()), false, None);
        match refresh_process_path() {
            Ok(()) => emit_progress(&app, &sdk_id, item.name, "Completed", Some(100), Some(format!("{} installed successfully. Restart terminals to use the new tools.", item.name)), true, Some(true)),
            Err(error) => emit_progress(&app, &sdk_id, item.name, "Installed — PATH refresh warning", Some(100), Some(error), true, Some(true)),
        }
    } else {
        let code = exit_status.as_ref().and_then(|status| status.code()).map(|code| code.to_string()).unwrap_or_else(|| "unknown".into());
        emit_progress(&app, &sdk_id, item.name, "Failed", None, Some(format!("winget installation failed (exit code {code}). Check the diagnostic output above and Windows App Installer.")), true, Some(false));
    }
}

#[tauri::command]
pub fn install_sdk(
    app: AppHandle,
    manager: State<'_, SdkManager>,
    sdk_id: String,
) -> Result<(), String> {
    let item = package(&sdk_id)?;
    {
        let mut active = manager.active.lock().map_err(|_| "SDK manager is unavailable".to_string())?;
        if !active.insert(sdk_id.clone()) {
            return Err(format!("{} is already installing.", item.name));
        }
    }

    let active = Arc::clone(&manager.active);
    let id_for_thread = sdk_id.clone();
    let spawn_result = thread::Builder::new()
        .name(format!("studio-sdk-{sdk_id}"))
        .spawn(move || {
            run_install(app, sdk_id.clone(), item);
            if let Ok(mut active) = active.lock() {
                active.remove(&sdk_id);
            }
        });

    if let Err(error) = spawn_result {
        if let Ok(mut active) = manager.active.lock() {
            active.remove(&id_for_thread);
        }
        return Err(format!("Could not start installer worker: {error}"));
    }
    Ok(())
}
