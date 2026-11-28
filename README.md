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
│  │  commands/pty.rs*      — ConPTY process spawn, I/O, resize      │        │
│  │  commands/toolchain.rs*— SDK/installer download + silent exec   │        │
│  │  commands/mesh.rs*     — .obj/.glb/.stl parse + serialize       │        │
│  │  commands/ai.rs*       — Gemini REST bridge, key storage        │        │
│  │                                                                 │        │
│  │  * = later phase (see Roadmap)                                 │        │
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
│           └── fs.rs                # read_dir_tree, read/write/create/rename/delete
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

## 3. Tech Stack (Phase 1 slice)

| Layer | Technology |
|---|---|
| Native shell / IPC | Rust, Tauri v2 (`tauri-plugin-dialog` for folder picking) |
| UI framework | React 18 + TypeScript, Vite |
| Styling | Tailwind CSS (dark glassmorphic theme, custom `studio-*` palette) |
| Code editor | Monaco Editor (bundled locally, workers self-hosted — no CDN) |
| Languages wired up | TS/JS, Python, Rust, C#, HTML/CSS/SCSS/LESS, JSON, Markdown (+ live preview), YAML, Shell, PowerShell, SQL, XML |

Later phases add: `portable-pty`/ConPTY + xterm.js (terminal), `three` / `@react-three/fiber` (3D viewport), a Gemini REST client (AI assistant), and the Extensions/SDK installer manager.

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

The existing Phase 1 editor, file explorer, save behavior, and release packaging are retained. The Windows CI workflow validates TypeScript, Vite, Rust check/clippy/formatting, then builds and smoke-tests the app and installer.

## 6. Roadmap (next phases)

1. **Phase 2 — Real integrated terminal.** `portable-pty`/ConPTY backend in Rust, xterm.js frontend, multi-tab terminals, resize/SIGWINCH handling, ANSI + shell history.
2. **Phase 3 — Extensions & SDK manager.** One-click silent installers (`winget` / `/quiet` MSI/EXE flags) for .NET 10, Python 3, Node.js, Rust, Git & C/C++ build tools, with a live progress-card UI streaming bytes/percent/stage and automatic `PATH` refresh.
2. **Phase 4 — Integrated 3D modeler.** React Three Fiber viewport, transform gizmos, primitive spawner, wireframe/solid toggle, and a Rust mesh parser/serializer for `.obj` / `.glb` / `.stl` import-export.
3. **Phase 5 — AI assistant bridge.** Gemini REST client (Rust async or Python sidecar), local API-key storage, model selector, streaming chat, "Insert at Cursor" / "Explain-Fix Selected".

Each phase lands as its own complete, compiling, production-quality slice.
