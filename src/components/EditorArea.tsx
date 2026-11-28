import Editor, { type OnMount } from "@monaco-editor/react";
import type { EditorTab } from "@/types/workspace";
import { IconSparkle } from "@/components/icons";
import { MarkdownPreview } from "@/components/MarkdownPreview";

interface EditorAreaProps {
  tab: EditorTab | null;
  onChange: (id: string, value: string) => void;
  onSave: (id: string) => void;
  onSelectionChange?: (selectedCode: string, cursorOffset: number) => void;
}

export function EditorArea({ tab, onChange, onSave, onSelectionChange }: EditorAreaProps) {
  const onMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (tab) onSave(tab.id);
    });
    const reportSelection = () => {
      const model = editor.getModel();
      const selection = editor.getSelection();
      const position = editor.getPosition();
      if (!model || !position) return;
      onSelectionChange?.(selection ? model.getValueInRange(selection) : "", model.getOffsetAt(position));
    };
    const selectionListener = editor.onDidChangeCursorSelection(reportSelection);
    editor.onDidDispose(() => selectionListener.dispose());
    reportSelection();
  };

  if (!tab) {
    return (
      <div className="flex h-full w-full flex-1 flex-col items-center justify-center gap-4 bg-studio-bg text-studio-textDim">
        <IconSparkle className="h-10 w-10 text-studio-accent2/60" />
        <div className="text-center">
          <p className="text-sm font-medium text-studio-text/80">Welcome to Studio</p>
          <p className="mt-1 text-xs">Open a folder and select a file to start editing.</p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-1 text-[11px] text-studio-textDim">
          <span>Ctrl+S</span>
          <span>Save file</span>
          <span>Ctrl+W</span>
          <span>Close tab</span>
          <span>Ctrl+`</span>
          <span>Toggle terminal</span>
        </div>
      </div>
    );
  }

  const isMarkdown = tab.language === "markdown";

  return (
    <div className="flex h-full w-full flex-1 bg-[#0b0d12]">
      <div className={isMarkdown ? "h-full w-1/2" : "h-full w-full"}>
        <Editor
          key={tab.id}
          path={tab.path}
          defaultLanguage={tab.language}
          value={tab.content}
          theme="studio-dark"
          onMount={onMount}
          onChange={(value) => onChange(tab.id, value ?? "")}
          options={{
            fontFamily: "Cascadia Code, Consolas, monospace",
            fontSize: 13,
            fontLigatures: true,
            minimap: { enabled: true },
            smoothScrolling: true,
            cursorBlinking: "smooth",
            padding: { top: 12 },
            automaticLayout: true,
            tabSize: 2,
            wordWrap: "off",
            scrollBeyondLastLine: false,
            renderLineHighlight: "gutter",
            bracketPairColorization: { enabled: true },
          }}
        />
      </div>
      {isMarkdown && (
        <div className="h-full w-1/2">
          <MarkdownPreview source={tab.content} />
        </div>
      )}
    </div>
  );
}
