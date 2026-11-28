import type { EditorTab } from "@/types/workspace";

interface StatusBarProps {
  tab: EditorTab | null;
}

export function StatusBar({ tab }: StatusBarProps) {
  const lineCount = tab ? tab.content.split("\n").length : 0;

  return (
    <footer className="flex h-6 w-full shrink-0 items-center justify-between border-t border-studio-border bg-studio-accent/90 px-3 text-[11px] font-medium text-[#0b0d12]">
      <div className="flex items-center gap-3">
        <span>Studio v0.1.0</span>
        {tab && <span>{tab.isDirty ? "● Unsaved changes" : "Saved"}</span>}
      </div>
      <div className="flex items-center gap-3">
        {tab && (
          <>
            <span className="uppercase">{tab.language}</span>
            <span>{lineCount} lines</span>
            <span>UTF-8</span>
          </>
        )}
      </div>
    </footer>
  );
}
