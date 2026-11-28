import type { EditorTab } from "@/types/workspace";
import { IconClose, IconDot } from "@/components/icons";

interface TabBarProps {
  tabs: EditorTab[];
  activeTabId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}

export function TabBar({ tabs, activeTabId, onSelect, onClose }: TabBarProps) {
  if (tabs.length === 0) return null;

  return (
    <div className="flex h-9 w-full shrink-0 overflow-x-auto border-b border-studio-border bg-[#0d0f16]/60">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            className={`tab ${isActive ? "tab-active" : ""}`}
            onClick={() => onSelect(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              }
            }}
          >
            {tab.isDirty && <IconDot className="h-2 w-2 shrink-0 text-studio-accent" />}
            <span className="max-w-[160px] truncate">{tab.name}</span>
            <button
              className="icon-btn"
              aria-label={`Close ${tab.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
            >
              <IconClose className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
