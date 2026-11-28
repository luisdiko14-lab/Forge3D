import type { FsEntry } from "@/types/workspace";
import { FileTree } from "@/components/FileTree";
import { IconFolderOpen } from "@/components/icons";

interface SidebarProps {
  projectName: string | null;
  root: FsEntry | null;
  activePath: string | null;
  isLoading: boolean;
  onOpenFolder: () => void;
  onOpenFile: (entry: FsEntry) => void;
}

export function Sidebar({ projectName, root, activePath, isLoading, onOpenFolder, onOpenFile }: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-studio-border bg-studio-panel backdrop-blur-md">
      <div className="flex h-9 shrink-0 items-center justify-between px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-textDim">
          Explorer
        </span>
      </div>

      {root ? (
        <>
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-studio-text/70">
            {projectName}
          </div>
          <div className="flex-1 overflow-y-auto pb-4">
            <FileTree root={root} activePath={activePath} onOpenFile={onOpenFile} />
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <IconFolderOpen className="h-8 w-8 text-studio-textDim" />
          <p className="text-xs text-studio-textDim">No folder opened yet.</p>
          <button
            className="rounded border border-studio-border bg-white/5 px-3 py-1.5 text-xs font-medium text-studio-text hover:bg-white/10"
            onClick={onOpenFolder}
            disabled={isLoading}
          >
            {isLoading ? "Opening…" : "Open Folder"}
          </button>
        </div>
      )}
    </aside>
  );
}
