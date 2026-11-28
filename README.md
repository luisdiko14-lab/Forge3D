# Studio

A lightweight, fast, dark-themed desktop IDE and 3D workspace for Windows — built on a native Rust core (Tauri v2) with a React + TypeScript UI, a real ConPTY terminal, a Monaco-powered multi-language editor, an integrated Three.js 3D modeler, and a Gemini-backed AI assistant.

This repository is being built **iteratively, phase by phase**. Each phase is fully implemented end to end (no stubs, no `TODO`s) before the next one starts.

---

## 1. Architecture Blueprint

```
┌──────────────────────────────────────────────────────────────────────────┐
│                               Studio.exe                                 │
│                                                                            │
│  ┌──────────────────────────────┐   IPC (tauri::command / events)        │
│  │   Frontend — WebView (React)  │◄───────────────────────────────┐      │
│  │                                │                                 │      │
│  │  • Glassmorphic dark shell     │                                 │      │
│  │  • Monaco multi-tab editor     │                                 │      │
│  │  • File explorer tree          │                                 │      │
│  │  • xterm.js terminal panel     │                                 │      │
│  │  • R3F 3D viewport              │                                 │      │
│  │  • Gemini chat side panel       │                                 │      │
│  └──────────────────────────────┘                                 │      │
│                 ▲                                                   │      │
│                 │ invoke() / listen()                                │      │
│                 ▼                                                   │      │
│  ┌──────────────────────────────────────────────────────────────┐  │      │
│  │                     Rust Core (Tauri v2 host)                 │◄─┘      │
│  │                                                                 │        │
│  │  commands/fs.rs        — file tree, read/write/create/rename    │        │
│  │  commands/terminal.rs  — ConPTY process spawn, I/O, resize      │        │
│  │  commands/sdk.rs       — winget SDK install + progress events   │        │
│  │  commands/mesh.rs      — OBJ/GLB/STL parse + OBJ/STL export     │        │
│  │  commands/ai.rs        — Gemini REST bridge + Windows key vault │        │
│  └──────────────────────────────────────────────────────────────┘        │
└──────────────────────────────────────────────────────────────────────────┘
```

**Why this split:** the Rust core owns everything that needs OS-level access or must stay fast and small (process spawning, file I/O, installers, mesh parsing). The WebView only renders UI and talks to Rust over Tauri's IPC — no Node/Electron runtime, which is what keeps idle RAM low and startup near-instant.

---

## 2. Directory Tree

```
Forge3D/
├── .github/
│   └── workflows/
│       └── release.yml            # Windows CI: build, bundle, smoke test, release
├── src-tauri/                      # Rust backend (the native core)
│   ├── Cargo.toml
│   ├── build.rs
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── default.json            # IPC/window/dialog permission grants
│   ├── icons/                      # App icon set (ico/png, generated)
│   └── src/
│       ├── main.rs                 # Binary entrypoint
│       ├── lib.rs                  # Tauri Builder, plugin + command registry
│       └── commands/
│           ├── mod.rs
│           ├── fs.rs                # read_dir_tree, read/write/create/rename/delete
│           ├── terminal.rs          # PTY sessions, shell I/O and resize
│           ├── sdk.rs               # allowlisted winget installers + progress
│           ├── mesh.rs              # OBJ/GLB/STL import, OBJ/STL export
│           └── ai.rs                # Gemini model discovery, secure key, streaming
├── src/                             # Frontend (React + TypeScript)
│   ├── main.tsx                     # React root, Monaco worker bootstrap
│   ├── App.tsx                      # Shell layout + editor/tab/file state
│   ├── monacoSetup.ts                # Local Monaco workers + "studio-dark" theme
│   ├── vite-env.d.ts
│   ├── components/
│   │   ├── TitleBar.tsx              # Frameless window controls + drag region
│   │   ├── ActivityBar.tsx           # Left icon rail (Explorer/Search/3D/Ext/AI)
│   │   ├── Sidebar.tsx                # Explorer panel shell
│   │   ├── FileTree.tsx               # Recursive file/folder tree
│   │   ├── TabBar.tsx                 # Multi-tab strip with dirty indicators
│   │   ├── EditorArea.tsx             # Monaco host + Markdown split preview
│   │   ├── MarkdownPreview.tsx        # Live rendered Markdown pane
│   │   ├── StatusBar.tsx              # Language / line count / dirty state
│   │   ├── TerminalPanel.tsx          # xterm.js sessions, shell tabs and resize
│   │   ├── ExtensionsPanel.tsx        # SDK installer cards + live logs/progress
│   │   ├── ModelerPanel.tsx           # Three.js scene editor + model import/export
│   │   ├── AssistantPanel.tsx         # Gemini chat, model selector and code actions
│   │   └── icons.tsx                  # Inline SVG icon set
│   ├── hooks/
│   │   └── useWorkspaceApi.ts         # Typed wrappers over Tauri commands
│   ├── lib/
│   │   └── markdown.ts                 # Dependency-free Markdown → HTML renderer
│   ├── types/
│   │   └── workspace.ts                # FsEntry / EditorTab / language-by-extension
│   └── styles/
│       └── globals.css                 # Tailwind layers + glass/tab/tree styles
├── index.html
├── package.json
├── tsconfig.json / tsconfig.node.json
├── tailwind.config.js / postcss.config.js
└── vite.config.ts
```

---

## 3. Tech Stack

| Layer | Technology |
|---|---|
| Native shell / IPC | Rust, Tauri v2 (`tauri-plugin-dialog` for folder picking) |
| UI framework | React 18 + TypeScript, Vite |
| Styling | Tailwind CSS (dark glassmorphic theme, custom `studio-*` palette) |
| Code editor | Monaco Editor (bundled locally, workers self-hosted — no CDN) |
| Languages wired up | TS/JS, Python, Rust, C#, HTML/CSS/SCSS/LESS, JSON, Markdown (+ live preview), YAML, Shell, PowerShell, SQL, XML |

The full stack now includes `portable-pty`, xterm.js, `winget` installer orchestration, `three` / React Three Fiber, Rust mesh parsers, `reqwest` Gemini streaming, and Windows Credential Manager integration.

---

## 4. Phase 1 — Status: ✅ Complete

**Delivered in this phase:**

- Frameless Tauri v2 window (custom titlebar: drag region, minimize/maximize/close, transparent + `decorations:false`) with a dark glassmorphic shell (blurred panels, translucent borders, accent-colored active states).
- Activity Bar + Explorer sidebar backed by real filesystem commands (`read_dir_tree`, `read_text_file`, `write_text_file`, `create_file`, `create_directory`, `rename_path`, `delete_path`) implemented in Rust — no mocked data.
- Monaco multi-tab editor: open any file from the tree, edit, `Ctrl+S` to save (writes through IPC to disk), dirty-state dot per tab, `Ctrl+W` to close, confirmation prompt on closing unsaved tabs.
- Syntax highlighting + IntelliSense scaffolding for JS/TS, Python, Rust, C#, HTML/CSS, JSON, and Markdown, with Monaco's TS/JS language service configured for ES2021/JSX.
- Live side-by-side Markdown preview (custom renderer in `src/lib/markdown.ts` — headings, emphasis, code fences, lists, links/images, blockquotes, rules; no external parser dependency).
- Status bar (active language, line count, dirty/saved state, encoding).
- A complete, versioned Windows release pipeline (`.github/workflows/release.yml`) that builds the Tauri app on `windows-latest`, produces an NSIS `Studio-Setup.exe` and MSI, zips a portable build, **smoke-tests the compiled binary** (launches it, confirms the process survives a warm-up window, then terminates it cleanly and fails the job if it crashed or never started), and uploads both installer artifacts to the GitHub Release.

**Verified locally in this environment:**
- `npm run build` — TypeScript project build + Vite bundle succeed.
- `cargo check` / `cargo clippy --all-targets` against the Rust core — clean, no warnings.

### Running it

```bash
npm install
npm run tauri dev     # launches the Tauri dev window with HMR
```

Production build (on Windows, with the Rust toolchain + WebView2 installed):

```bash
npm run tauri build   # produces NSIS + MSI installers under src-tauri/target/release/bundle
```

---

## 5. Phase 2 — Integrated Terminal: implementation landed

**Delivered:**

- Native Rust PTY sessions through `portable-pty`, using Windows ConPTY on Windows and the platform-native PTY elsewhere.
- Real PowerShell (`powershell.exe`), Command Prompt (`cmd.exe`), and Bash (`bash.exe`) process launch with the selected workspace as the working directory.
- xterm.js terminal rendering with ANSI/VT color support, 5,000-line scrollback, blinking cursor, Cascadia/Consolas monospace typography, and keyboard input.
- Independent concurrent terminal sessions with tab switching, per-session close, and automatic cleanup of the child process.
- Live output events from Rust to the frontend, input forwarding to the PTY, and terminal resize propagation to the OS pseudo-console.
- Integrated bottom panel with PowerShell/CMD/Bash launch buttons and `Ctrl+`` toggle shortcut.
- Windows CI and release workflows install dependencies with `npm install` so the new xterm packages are resolved into the lockfile during the build.

The existing Phase 1 editor, file explorer, save behavior, and release packaging are retained. The Windows CI workflow validates TypeScript and Vite, formats the Rust sources, runs Rust check/clippy, then builds and smoke-tests the app and installer.

## 6. Phase 3 — Extensions & SDK Manager: implementation landed

- One-click Windows Package Manager installs for .NET 10 SDK, Python 3.13, Node.js LTS, Rustup/Cargo, Git and Visual Studio C++ Build Tools.
- Package IDs and installer arguments are allowlisted in Rust; arbitrary commands and package identifiers cannot be supplied by the frontend.
- Installers run on background worker threads. Stdout/stderr diagnostics are streamed to the UI with stage detection and real percentages when winget emits them.
- Process PATH is refreshed from Windows environment settings after successful installs. Existing terminals should be restarted to inherit it.
- The GUI shows per-tool status, indeterminate progress when the installer does not publish a percentage, and diagnostic output. Winget does not reliably expose downloaded byte counts, so the interface does not fabricate byte-level progress.

## 7. Phase 4 — Integrated 3D Modeler: implementation landed

- React Three Fiber / Three.js real-time viewport with orbit, pan and zoom controls, move/rotate/scale transform gizmos, and cube/sphere/cylinder/plane primitives.
- Scene hierarchy, selection, transform inspector, delete action, and solid/wireframe shading.
- Rust imports OBJ, STL, glTF and GLB mesh geometry. Rust exports OBJ and STL; Three.js GLTFExporter writes binary GLB files through the native file command.

## 8. Phase 5 — Gemini AI Assistant: implementation landed

- Gemini API key is stored using the Windows Credential Manager via the OS keyring; it is not written to project files or frontend storage.
- Available generation models are discovered from the Gemini API and exposed in a selector.
- Gemini streaming responses are forwarded to the UI through Tauri events.
- Monaco selection can be sent for explanation or repair, and fenced code from an assistant response can be inserted at the saved editor cursor position.

## 9. Remaining engineering verification

The source and release workflow are committed, but the new Rust dependencies and Windows-specific features still need a successful Windows Actions build before these phases can be called compile-verified. Use `npm install`, then `npm run tauri dev` on Windows with Rust stable and WebView2 installed.

Each phase is committed directly to `main` and retains the Phase 1 editor and filesystem modules.
