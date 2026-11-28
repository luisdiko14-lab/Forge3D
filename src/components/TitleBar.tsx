import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";

const appWindow = getCurrentWindow();

interface TitleBarProps {
  projectName: string | null;
  activeFileName: string | null;
}

/**
 * Custom frameless titlebar. Tauri's default decorations are disabled
 * (see tauri.conf.json) so this component owns window drag + the
 * minimize/maximize/close controls, matching a VS Code-style shell.
 */
export function TitleBar({ projectName, activeFileName }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    appWindow.isMaximized().then(setIsMaximized);
    appWindow
      .onResized(() => {
        appWindow.isMaximized().then(setIsMaximized);
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => unlisten?.();
  }, []);

  const title = activeFileName
    ? `${activeFileName} — ${projectName ?? "Studio"}`
    : projectName ?? "Studio";

  return (
    <div className="titlebar-drag flex h-9 w-full select-none items-center justify-between border-b border-studio-border bg-[#0d0f16]/90 text-studio-textDim">
      <div className="flex h-full items-center gap-2 pl-3">
        <div className="h-3.5 w-3.5 rounded-sm bg-gradient-to-br from-studio-accent to-studio-accent2" />
        <span className="text-xs font-medium tracking-wide text-studio-text/80">Studio</span>
      </div>

      <div className="pointer-events-none absolute left-1/2 top-0 flex h-9 -translate-x-1/2 items-center text-xs text-studio-textDim/80">
        {title}
      </div>

      <div className="titlebar-no-drag flex h-full items-stretch">
        <button
          className="titlebar-button"
          aria-label="Minimize"
          onClick={() => appWindow.minimize()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10">
            <rect x="0" y="4.5" width="10" height="1" fill="currentColor" />
          </svg>
        </button>
        <button
          className="titlebar-button"
          aria-label={isMaximized ? "Restore" : "Maximize"}
          onClick={() => appWindow.toggleMaximize()}
        >
          {isMaximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path
                d="M2.5 0.5H9.5V7.5H7.5V2.5H2.5V0.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.8"
              />
              <rect x="0.5" y="2.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="0.8" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10">
              <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="0.9" />
            </svg>
          )}
        </button>
        <button
          className="titlebar-button titlebar-button-close"
          aria-label="Close"
          onClick={() => appWindow.close()}
        >
          <svg width="10" height="10" viewBox="0 0 10 10">
            <path d="M0.5 0.5L9.5 9.5M9.5 0.5L0.5 9.5" stroke="currentColor" strokeWidth="1" />
          </svg>
        </button>
      </div>
    </div>
  );
}
