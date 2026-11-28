/** A single node in the file explorer tree, mirrored from the Rust `FsEntry` struct. */
export interface FsEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FsEntry[];
}

/** One open editor tab. `isDirty` tracks unsaved changes against `savedContent`. */
export interface EditorTab {
  id: string;
  path: string;
  name: string;
  language: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
}

/** Maps a file extension to the Monaco language id used for highlighting/IntelliSense. */
export const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  pyi: "python",
  rs: "rust",
  cs: "csharp",
  html: "html",
  htm: "html",
  css: "css",
  scss: "scss",
  less: "less",
  json: "json",
  jsonc: "jsonc",
  md: "markdown",
  markdown: "markdown",
  toml: "ini",
  yaml: "yaml",
  yml: "yaml",
  sh: "shell",
  bash: "shell",
  ps1: "powershell",
  sql: "sql",
  xml: "xml",
  txt: "plaintext",
};

export function languageForPath(path: string): string {
  const fileName = path.split(/[/\\]/).pop() ?? path;
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0) return "plaintext";
  const ext = fileName.slice(dotIndex + 1).toLowerCase();
  return LANGUAGE_BY_EXTENSION[ext] ?? "plaintext";
}

export function nameForPath(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}
