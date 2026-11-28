import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";

type Shell = "powershell" | "cmd" | "bash";
interface TerminalTab {
  sessionId: string;
  shell: Shell;
  label: string;
}
interface OutputEvent {
  sessionId: string;
  data: string;
}
interface ExitEvent {
  sessionId: string;
}

const shellLabels: Record<Shell, string> = {
  powershell: "PowerShell",
  cmd: "Command Prompt",
  bash: "Bash",
};

interface TerminalViewProps {
  tab: TerminalTab;
  active: boolean;
}

function TerminalView({ tab, active }: TerminalViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const terminal = new Terminal({
      cursorBlink: true,
      convertEol: false,
      scrollback: 5000,
      fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.35,
      theme: {
        background: "#10131b",
        foreground: "#d8deed",
        cursor: "#8b9cff",
        selectionBackground: "#5668a866",
        black: "#171b26",
        red: "#ff6b82",
        green: "#8bd49c",
        yellow: "#f4c77b",
        blue: "#83a5ff",
        magenta: "#c49bff",
        cyan: "#79dce8",
        white: "#d8deed",
        brightBlack: "#68738b",
        brightRed: "#ff8799",
        brightGreen: "#a5e6b1",
        brightYellow: "#ffda91",
        brightBlue: "#9bb5ff",
        brightMagenta: "#d2b3ff",
        brightCyan: "#9cecf2",
        brightWhite: "#ffffff",
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    terminalRef.current = terminal;
    fitRef.current = fit;

    const dataSubscription = terminal.onData((data) => {
      void invoke("write_terminal", { sessionId: tab.sessionId, data }).catch((error) => {
        terminal.write(`\r\n\x1b[31mTerminal write failed: ${String(error)}\x1b[0m\r\n`);
      });
    });

    let disposed = false;
    let unlistenOutput: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;
    void listen<OutputEvent>("terminal-output", (event) => {
      if (event.payload.sessionId === tab.sessionId) terminal.write(event.payload.data);
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenOutput = unlisten;
    });
    void listen<ExitEvent>("terminal-exit", (event) => {
      if (event.payload.sessionId === tab.sessionId) {
        terminal.write("\r\n\x1b[90m[process exited]\x1b[0m\r\n");
      }
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenExit = unlisten;
    });

    const resize = () => {
      if (disposed || host.clientWidth === 0 || host.clientHeight === 0) return;
      try {
        fit.fit();
        void invoke("resize_terminal", {
          sessionId: tab.sessionId,
          cols: terminal.cols,
          rows: terminal.rows,
        }).catch(() => undefined);
      } catch {
        // The host can briefly report a zero-size layout during window transitions.
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const frame = window.requestAnimationFrame(resize);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      unlistenOutput?.();
      unlistenExit?.();
      dataSubscription.dispose();
      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [tab.sessionId]);

  useEffect(() => {
    if (!active) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        fitRef.current?.fit();
        const terminal = terminalRef.current;
        if (terminal) {
          void invoke("resize_terminal", {
            sessionId: tab.sessionId,
            cols: terminal.cols,
            rows: terminal.rows,
          }).catch(() => undefined);
          terminal.focus();
        }
      } catch {
        // Ignore transient zero-sized layouts while the panel animates open.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, tab.sessionId]);

  return <div ref={hostRef} className={`terminal-view ${active ? "terminal-view-active" : ""}`} />;
}

interface TerminalPanelProps {
  cwd: string | null;
  onClose: () => void;
}

export function TerminalPanel({ cwd, onClose }: TerminalPanelProps) {
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const startedRef = useRef(false);
  const tabsRef = useRef<TerminalTab[]>([]);
  tabsRef.current = tabs;

  const createTerminal = useCallback(async (shell: Shell) => {
    setCreating(true);
    try {
      const sessionId = await invoke<string>("spawn_terminal", {
        shell,
        cwd,
        cols: 100,
        rows: 28,
      });
      const tab: TerminalTab = {
        sessionId,
        shell,
        label: shellLabels[shell],
      };
      setTabs((current) => [...current, tab]);
      setActiveId(sessionId);
    } catch (error) {
      console.error("Unable to start terminal", error);
      window.alert(`Unable to start ${shellLabels[shell]}: ${String(error)}`);
    } finally {
      setCreating(false);
    }
  }, [cwd]);

  useEffect(() => () => {
    for (const tab of tabsRef.current) {
      void invoke("close_terminal", { sessionId: tab.sessionId }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void createTerminal("powershell");
  }, [createTerminal]);

  const closeTab = async (sessionId: string) => {
    await invoke("close_terminal", { sessionId }).catch((error) => {
      console.error("Unable to close terminal", error);
    });
    setTabs((current) => {
      const index = current.findIndex((tab) => tab.sessionId === sessionId);
      const next = current.filter((tab) => tab.sessionId !== sessionId);
      if (activeId === sessionId) {
        setActiveId(next[index]?.sessionId ?? next[index - 1]?.sessionId ?? null);
      }
      return next;
    });
  };

  return (
    <section className="terminal-panel" aria-label="Integrated terminal">
      <header className="terminal-toolbar">
        <div className="terminal-tabs" role="tablist" aria-label="Terminal sessions">
          {tabs.map((tab) => (
            <div
              className={`terminal-tab ${activeId === tab.sessionId ? "terminal-tab-active" : ""}`}
              key={tab.sessionId}
              role="tab"
              aria-selected={activeId === tab.sessionId}
            >
              <button onClick={() => setActiveId(tab.sessionId)}>{tab.label}</button>
              <button
                className="terminal-tab-close"
                aria-label={`Close ${tab.label}`}
                onClick={() => void closeTab(tab.sessionId)}
              >
                ×
              </button>
            </div>
          ))}
          <span className="terminal-tab-count">{tabs.length} session{tabs.length === 1 ? "" : "s"}</span>
        </div>
        <div className="terminal-actions">
          <button disabled={creating} onClick={() => void createTerminal("powershell")}>＋ PowerShell</button>
          <button disabled={creating} onClick={() => void createTerminal("cmd")}>＋ CMD</button>
          <button disabled={creating} onClick={() => void createTerminal("bash")}>＋ Bash</button>
          <button title="Close terminal panel" aria-label="Close terminal panel" onClick={onClose}>⌄</button>
        </div>
      </header>
      <div className="terminal-content">
        {tabs.map((tab) => (
          <TerminalView key={tab.sessionId} tab={tab} active={activeId === tab.sessionId} />
        ))}
        {tabs.length === 0 && (
          <div className="terminal-empty">
            <span>Terminal session closed</span>
            <button onClick={() => void createTerminal("powershell")} disabled={creating}>Start PowerShell</button>
          </div>
        )}
      </div>
    </section>
  );
}
