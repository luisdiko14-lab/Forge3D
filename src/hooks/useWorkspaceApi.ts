import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { FsEntry } from "@/types/workspace";

/**
 * Thin typed wrapper around the Tauri commands exposed by the Rust backend
 * (see src-tauri/src/commands/fs.rs). Kept as plain async functions rather
 * than a class so components can import only what they need.
 */
export async function pickFolder(): Promise<string | null> {
  const selected = await openDialog({ directory: true, multiple: false });
  if (Array.isArray(selected)) return selected[0] ?? null;
  return selected;
}

export async function readDirTree(path: string): Promise<FsEntry> {
  return invoke<FsEntry>("read_dir_tree", { path });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export async function writeTextFile(path: string, contents: string): Promise<void> {
  return invoke<void>("write_text_file", { path, contents });
}

export async function createFile(parentDir: string, name: string): Promise<string> {
  return invoke<string>("create_file", { parentDir, name });
}

export async function createDirectory(parentDir: string, name: string): Promise<string> {
  return invoke<string>("create_directory", { parentDir, name });
}

export async function renamePath(path: string, newName: string): Promise<string> {
  return invoke<string>("rename_path", { path, newName });
}

export async function deletePath(path: string, isDirectory: boolean): Promise<void> {
  return invoke<void>("delete_path", { path, isDirectory });
}
