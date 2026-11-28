import { useState } from "react";
import type { FsEntry } from "@/types/workspace";
import { IconChevronRight, IconFile, IconFolder, IconFolderOpen } from "@/components/icons";

interface FileTreeProps {
  root: FsEntry;
  activePath: string | null;
  onOpenFile: (entry: FsEntry) => void;
}

export function FileTree({ root, activePath, onOpenFile }: FileTreeProps) {
  return (
    <div className="py-1">
      {(root.children ?? []).map((child) => (
        <FileTreeNode key={child.path} entry={child} depth={0} activePath={activePath} onOpenFile={onOpenFile} />
      ))}
    </div>
  );
}

interface FileTreeNodeProps {
  entry: FsEntry;
  depth: number;
  activePath: string | null;
  onOpenFile: (entry: FsEntry) => void;
}

function FileTreeNode({ entry, depth, activePath, onOpenFile }: FileTreeNodeProps) {
  const [expanded, setExpanded] = useState(depth < 1);
  const isActive = entry.path === activePath;
  const paddingLeft = 10 + depth * 14;

  if (entry.isDirectory) {
    return (
      <div>
        <div
          className={`tree-row ${isActive ? "tree-row-active" : ""}`}
          style={{ paddingLeft }}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <IconChevronRight
            className={`h-3 w-3 shrink-0 text-studio-textDim transition-transform ${expanded ? "rotate-90" : ""}`}
          />
          {expanded ? (
            <IconFolderOpen className="h-3.5 w-3.5 shrink-0 text-studio-accent2" />
          ) : (
            <IconFolder className="h-3.5 w-3.5 shrink-0 text-studio-accent2" />
          )}
          <span className="truncate">{entry.name}</span>
        </div>
        {expanded && (
          <div>
            {(entry.children ?? []).map((child) => (
              <FileTreeNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                activePath={activePath}
                onOpenFile={onOpenFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`tree-row ${isActive ? "tree-row-active" : ""}`}
      style={{ paddingLeft: paddingLeft + 15 }}
      onClick={() => onOpenFile(entry)}
    >
      <IconFile className="h-3.5 w-3.5 shrink-0 text-studio-textDim" />
      <span className="truncate">{entry.name}</span>
    </div>
  );
}
