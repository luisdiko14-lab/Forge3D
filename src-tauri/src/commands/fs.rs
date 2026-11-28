use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// A single node in the project's file tree, sent to the frontend as JSON.
/// Directories are read recursively (depth-limited) so the explorer panel
/// can render the whole tree in one round trip.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub is_directory: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<FsEntry>>,
}

/// Directory names that are never expanded while building the tree, either
/// because they are build/dependency artifacts or because they are typically
/// enormous and would make the initial scan slow.
const IGNORED_DIR_NAMES: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    ".git",
    ".cache",
    "__pycache__",
];

/// Maximum directory recursion depth for the initial tree read. This keeps
/// the first paint fast even for very large workspaces; sub-trees deeper
/// than this simply appear as empty directories the user can still open
/// through the file explorer dialogs.
const MAX_DEPTH: usize = 12;

#[derive(Debug, Error)]
pub enum FsError {
    #[error("path does not exist: {0}")]
    NotFound(String),
    #[error("path is not a directory: {0}")]
    NotADirectory(String),
    #[error("path is not a file: {0}")]
    NotAFile(String),
    #[error("a file or folder named '{0}' already exists")]
    AlreadyExists(String),
    #[error("invalid file or folder name: {0}")]
    InvalidName(String),
    #[error("io error: {0}")]
    Io(String),
}

impl Serialize for FsError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

impl From<std::io::Error> for FsError {
    fn from(err: std::io::Error) -> Self {
        FsError::Io(err.to_string())
    }
}

fn entry_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

fn build_tree(path: &Path, depth: usize) -> Result<FsEntry, FsError> {
    let metadata = fs::metadata(path).map_err(|_| FsError::NotFound(path.display().to_string()))?;
    let is_directory = metadata.is_dir();
    let name = entry_name(path);

    if !is_directory || depth >= MAX_DEPTH {
        return Ok(FsEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_directory,
            children: None,
        });
    }

    let mut children = Vec::new();
    let read_dir = fs::read_dir(path)?;
    for entry in read_dir {
        let entry = entry?;
        let entry_path = entry.path();
        let file_name = entry_name(&entry_path);

        if file_name.starts_with('.') && file_name != ".github" {
            continue;
        }
        if entry_path.is_dir() && IGNORED_DIR_NAMES.contains(&file_name.as_str()) {
            continue;
        }

        children.push(build_tree(&entry_path, depth + 1)?);
    }

    // Directories first, then files, both alphabetically — matches the
    // convention most editors use for a predictable explorer.
    children.sort_by(|a, b| match (a.is_directory, b.is_directory) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(FsEntry {
        name,
        path: path.to_string_lossy().to_string(),
        is_directory: true,
        children: Some(children),
    })
}

#[tauri::command]
pub fn read_dir_tree(path: String) -> Result<FsEntry, FsError> {
    let root = PathBuf::from(&path);
    if !root.exists() {
        return Err(FsError::NotFound(path));
    }
    if !root.is_dir() {
        return Err(FsError::NotADirectory(path));
    }
    build_tree(&root, 0)
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, FsError> {
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err(FsError::NotAFile(path));
    }
    Ok(fs::read_to_string(p)?)
}

#[tauri::command]
pub fn write_text_file(path: String, contents: String) -> Result<(), FsError> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)?;
        }
    }
    fs::write(p, contents)?;
    Ok(())
}

fn validate_name(name: &str) -> Result<(), FsError> {
    let forbidden = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];
    if name.trim().is_empty() || name.chars().any(|c| forbidden.contains(&c)) {
        return Err(FsError::InvalidName(name.to_string()));
    }
    Ok(())
}

#[tauri::command]
pub fn create_file(parent_dir: String, name: String) -> Result<String, FsError> {
    validate_name(&name)?;
    let target = PathBuf::from(&parent_dir).join(&name);
    if target.exists() {
        return Err(FsError::AlreadyExists(name));
    }
    fs::File::create(&target)?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn create_directory(parent_dir: String, name: String) -> Result<String, FsError> {
    validate_name(&name)?;
    let target = PathBuf::from(&parent_dir).join(&name);
    if target.exists() {
        return Err(FsError::AlreadyExists(name));
    }
    fs::create_dir(&target)?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn rename_path(path: String, new_name: String) -> Result<String, FsError> {
    validate_name(&new_name)?;
    let source = PathBuf::from(&path);
    if !source.exists() {
        return Err(FsError::NotFound(path));
    }
    let target = source
        .parent()
        .map(|parent| parent.join(&new_name))
        .ok_or_else(|| FsError::InvalidName(new_name.clone()))?;
    if target.exists() {
        return Err(FsError::AlreadyExists(new_name));
    }
    fs::rename(&source, &target)?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn delete_path(path: String, is_directory: bool) -> Result<(), FsError> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(FsError::NotFound(path));
    }
    if is_directory {
        fs::remove_dir_all(p)?;
    } else {
        fs::remove_file(p)?;
    }
    Ok(())
}
