import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type SdkId = "dotnet" | "python" | "node" | "rust" | "git" | "cpp";
interface SdkDefinition {
  id: SdkId;
  name: string;
  version: string;
  description: string;
  command: string;
  mark: string;
}
interface InstallProgress {
  sdkId: string;
  name: string;
  stage: string;
  percent: number | null;
  log: string | null;
  completed: boolean;
  success: boolean | null;
}
const SDK_LIST: SdkDefinition[] = [
  { id: "dotnet", name: ".NET 10 SDK", version: "10.x", description: "Build modern C#, ASP.NET Core and .NET desktop applications.", command: "dotnet --info", mark: ".NET" },
  { id: "python", name: "Python 3", version: "3.13", description: "Python runtime and pip package manager.", command: "python --version", mark: "Py" },
  { id: "node", name: "Node.js LTS", version: "LTS", description: "Node.js runtime and npm for JavaScript and TypeScript.", command: "node --version", mark: "JS" },
  { id: "rust", name: "Rust + Cargo", version: "Stable", description: "Rust compiler, rustup toolchain manager and Cargo.", command: "rustc --version", mark: "Rs" },
  { id: "git", name: "Git", version: "Latest", description: "Distributed version control and Git command-line tools.", command: "git --version", mark: "Git" },
  { id: "cpp", name: "C++ Build Tools", version: "2022", description: "MSVC compiler, Windows SDK and recommended native build components.", command: "where.exe cl", mark: "C++" },
];

export function ExtensionsPanel() {
  const [progress, setProgress] = useState<Record<string, InstallProgress>>({});
  const [logs, setLogs] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen<InstallProgress>("sdk-install-progress", (event) => {
      const update = event.payload;
      setProgress((current) => ({ ...current, [update.sdkId]: update }));
      if (update.log) setLogs((current) => ({ ...current, [update.sdkId]: [...(current[update.sdkId] ?? []), update.log as string].slice(-60) }));
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const install = async (sdk: SdkDefinition) => {
    setErrors((current) => ({ ...current, [sdk.id]: "" }));
    setProgress((current) => ({
      ...current,
      [sdk.id]: {
        sdkId: sdk.id,
        name: sdk.name,
        stage: "Starting",
        percent: null,
        log: "Starting background installer…",
        completed: false,
        success: null,
      },
    }));
    try {
      await invoke("install_sdk", { sdkId: sdk.id });
    } catch (error) {
      setErrors((current) => ({ ...current, [sdk.id]: String(error) }));
      setLogs((current) => ({ ...current, [sdk.id]: [...(current[sdk.id] ?? []), String(error)].slice(-60) }));
      setProgress((current) => ({
        ...current,
        [sdk.id]: {
          sdkId: sdk.id,
          name: sdk.name,
          stage: "Failed",
          percent: null,
          log: String(error),
          completed: true,
          success: false,
        },
      }));
    }
  };

  return (
    <section className="sdk-manager">
      <header className="sdk-heading">
        <div>
          <div className="sdk-eyebrow">DEVELOPMENT ENVIRONMENT</div>
          <h1>Extensions &amp; SDKs</h1>
          <p>Install real developer toolchains directly into Windows. Installers run quietly in the background.</p>
        </div>
        <div className="sdk-platform"><span className="sdk-platform-dot" /> WINDOWS</div>
      </header>
      <div className="sdk-notice">
        <span className="sdk-notice-icon">i</span>
        <p>Installs use Windows Package Manager (winget) and official package publishers. Some installers may request elevation or require a Windows restart. Restart open terminals after installation to load updated PATH values.</p>
      </div>
      <div className="sdk-grid">
        {SDK_LIST.map((sdk) => {
          const item = progress[sdk.id];
          const busy = Boolean(item && !item.completed);
          const succeeded = item?.completed && item.success === true;
          return (
            <article className="sdk-card" key={sdk.id}>
              <div className="sdk-card-top">
                <div className={`sdk-mark sdk-mark-${sdk.id}`}>{sdk.mark}</div>
                <div className="sdk-version">{sdk.version}</div>
              </div>
              <h2>{sdk.name}</h2>
              <p className="sdk-description">{sdk.description}</p>
              <div className="sdk-command"><span>›</span> {sdk.command}</div>
              {item && (
                <div className="sdk-progress">
                  <div className="sdk-progress-row">
                    <span className={succeeded ? "sdk-success" : item.success === false ? "sdk-failed" : ""}>{item.stage}</span>
                    {item.percent !== null && <span>{item.percent}%</span>}
                  </div>
                  <div className="sdk-progress-track">
                    <div
                      className={`sdk-progress-fill ${busy && item.percent === null ? "sdk-progress-indeterminate" : ""} ${item.success === false ? "sdk-progress-error" : ""}`}
                      style={{ width: item.percent === null ? (succeeded ? "100%" : "36%") : `${item.percent}%` }}
                    />
                  </div>
                  {(logs[sdk.id]?.length ?? 0) > 0 && <div className="sdk-log-list">{logs[sdk.id].slice(-3).map((line, index) => <div className="sdk-log" key={`${sdk.id}-log-${index}`} title={line}>{line}</div>)}</div>}
                </div>
              )}
              {errors[sdk.id] && <p className="sdk-error">{errors[sdk.id]}</p>}
              <button className={`sdk-install-button ${succeeded ? "sdk-installed" : ""}`} disabled={busy} onClick={() => void install(sdk)}>
                {busy ? "Installing…" : succeeded ? "Install again" : item?.success === false ? "Retry installation" : "Install"}
                {!busy && <span>↗</span>}
              </button>
            </article>
          );
        })}
      </div>
      <footer className="sdk-footer">
        <span>INSTALLER ENGINE</span>
        <span>winget · silent mode · background diagnostics</span>
      </footer>
    </section>
  );
}
