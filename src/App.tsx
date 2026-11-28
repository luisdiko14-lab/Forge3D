import { useCallback, useEffect, useMemo, useState } from "react";
import { TitleBar } from "@/components/TitleBar";
import { ActivityBar, type ActivityView } from "@/components/ActivityBar";
import { Sidebar } from "@/components/Sidebar";
import { TabBar } from "@/components/TabBar";
import { EditorArea } from "@/components/EditorArea";
import { StatusBar } from "@/components/StatusBar";
import { TerminalPanel } from "@/components/TerminalPanel";
import { ExtensionsPanel } from "@/components/ExtensionsPanel";
import { ModelerPanel } from "@/components/ModelerPanel";
import { AssistantPanel } from "@/components/AssistantPanel";
import { MarketplaceWorkbench } from "@/components/MarketplaceWorkbench";
import { pickFolder, readDirTree, readTextFile, writeTextFile } from "@/hooks/useWorkspaceApi";
import type { EditorTab, FsEntry } from "@/types/workspace";
import { languageForPath } from "@/types/workspace";

let tabIdCounter = 0;
function nextTabId(): string {
  tabIdCounter += 1;
  return `tab-${tabIdCounter}`;
}

export default function App() {
  const [activityView, setActivityView] = useState<ActivityView>("explorer");
  const [root, setRoot] = useState<FsEntry | null>(null);
  const [isLoadingFolder, setIsLoadingFolder] = useState(false);
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);
  const [selectedCode, setSelectedCode] = useState("");
  const [cursorOffset, setCursorOffset] = useState(0);

  const activeTab = useMemo(() => tabs.find((t) => t.id === activeTabId) ?? null, [tabs, activeTabId]);

  const handleOpenFolder = useCallback(async () => {
    setIsLoadingFolder(true);
    try {
      const folder = await pickFolder();
      if (!folder) return;
      const tree = await readDirTree(folder);
      setRoot(tree);
    } catch (err) {
      console.error("Failed to open folder", err);
    } finally {
      setIsLoadingFolder(false);
    }
  }, []);

  const handleOpenFile = useCallback(
    async (entry: FsEntry) => {
      const existing = tabs.find((t) => t.path === entry.path);
      if (existing) {
        setActiveTabId(existing.id);
        return;
      }
      try {
        const content = await readTextFile(entry.path);
        const tab: EditorTab = {
          id: nextTabId(),
          path: entry.path,
          name: entry.name,
          language: languageForPath(entry.path),
          content,
          savedContent: content,
          isDirty: false,
        };
        setTabs((prev) => [...prev, tab]);
        setActiveTabId(tab.id);
      } catch (err) {
        console.error("Failed to read file", entry.path, err);
      }
    },
    [tabs]
  );

  const handleChange = useCallback((id: string, value: string) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === id ? { ...tab, content: value, isDirty: value !== tab.savedContent } : tab))
    );
  }, []);

  const handleSave = useCallback(
    async (id: string) => {
      const tab = tabs.find((t) => t.id === id);
      if (!tab || !tab.isDirty) return;
      try {
        await writeTextFile(tab.path, tab.content);
        setTabs((prev) =>
          prev.map((t) => (t.id === id ? { ...t, savedContent: t.content, isDirty: false } : t))
        );
      } catch (err) {
        console.error("Failed to save file", tab.path, err);
      }
    },
    [tabs]
  );

  const handleCloseTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        const index = prev.findIndex((t) => t.id === id);
        if (index === -1) return prev;
        const tab = prev[index];
        if (tab.isDirty) {
          const confirmed = window.confirm(`${tab.name} has unsaved changes. Close anyway?`);
          if (!confirmed) return prev;
        }
        const next = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          const fallback = next[index] ?? next[index - 1] ?? null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [activeTabId]
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const terminalHasFocus = Boolean((e.target as HTMLElement | null)?.closest(".terminal-panel"));
      if (mod && e.key.toLowerCase() === "w" && !terminalHasFocus) {
        e.preventDefault();
        if (activeTabId) handleCloseTab(activeTabId);
      }
      if (mod && e.key === "`") {
        e.preventDefault();
        setIsTerminalOpen((open) => !open);
      }
      if (mod && e.key.toLowerCase() === "o" && !terminalHasFocus) {
        e.preventDefault();
        handleOpenFolder();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeTabId, handleCloseTab, handleOpenFolder]);

  const projectName = root ? root.name : null;

  const handleInsertCode = useCallback((code: string) => {
    if (!activeTab) return;
    const offset = Math.max(0, Math.min(cursorOffset, activeTab.content.length));
    const updated = activeTab.content.slice(0, offset) + code + activeTab.content.slice(offset);
    handleChange(activeTab.id, updated);
    setSelectedCode("");
  }, [activeTab, cursorOffset, handleChange]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-studio-bg text-studio-text">
      <TitleBar projectName={projectName} activeFileName={activeTab?.name ?? null} />
      <div className="flex min-h-0 flex-1">
        <ActivityBar active={activityView} onSelect={setActivityView} onOpenSettings={() => setActivityView("assistant")} />
        {activityView === "explorer" && (
          <Sidebar
            projectName={projectName}
            root={root}
            activePath={activeTab?.path ?? null}
            isLoading={isLoadingFolder}
            onOpenFolder={handleOpenFolder}
            onOpenFile={handleOpenFile}
          />
        )}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {activityView === "marketplace" ? <MarketplaceWorkbench onOpenModeler={() => setActivityView("modeler")} /> : activityView === "extensions" ? <ExtensionsPanel /> : activityView === "modeler" ? <ModelerPanel /> : activityView === "assistant" ? <AssistantPanel selectedCode={selectedCode} onInsertCode={handleInsertCode} /> : <>
          <div className="flex min-h-0 items-center border-b border-studio-border">
            <div className="min-w-0 flex-1">
              <TabBar tabs={tabs} activeTabId={activeTabId} onSelect={setActiveTabId} onClose={handleCloseTab} />
            </div>
            <button
              className={`mx-2 flex h-7 shrink-0 items-center gap-2 rounded px-2 text-[11px] transition-colors hover:bg-white/10 ${isTerminalOpen ? "text-studio-accent" : "text-studio-textDim"}`}
              onClick={() => setIsTerminalOpen((open) => !open)}
              title="Toggle integrated terminal (Ctrl+backtick)"
              aria-pressed={isTerminalOpen}
            >
              <span>›_</span> Terminal
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <EditorArea tab={activeTab} onChange={handleChange} onSave={handleSave} onSelectionChange={(code, offset) => { setSelectedCode(code); setCursorOffset(offset); }} />
          </div>
          {isTerminalOpen && <TerminalPanel cwd={root?.path ?? null} onClose={() => setIsTerminalOpen(false)} />}
          </>}
        </main>
      </div>
      <StatusBar tab={activeTab} />
    </div>
  );
}
