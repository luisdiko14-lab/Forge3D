import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";

import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

// Route Monaco's web worker requests to locally bundled workers instead of
// fetching them from a CDN. This keeps the editor fully offline-capable and
// fast to boot inside the Tauri webview.
self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    switch (label) {
      case "json":
        return new jsonWorker();
      case "css":
      case "scss":
      case "less":
        return new cssWorker();
      case "html":
      case "handlebars":
      case "razor":
        return new htmlWorker();
      case "typescript":
      case "javascript":
        return new tsWorker();
      default:
        return new editorWorker();
    }
  },
};

// Tell @monaco-editor/react to use this already-configured monaco instance
// rather than downloading its own copy at runtime.
loader.config({ monaco });

monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
  target: monaco.languages.typescript.ScriptTarget.ESNext,
  module: monaco.languages.typescript.ModuleKind.ESNext,
  moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
  jsx: monaco.languages.typescript.JsxEmit.React,
  allowNonTsExtensions: true,
  esModuleInterop: true,
  strict: true,
});

monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
  target: monaco.languages.typescript.ScriptTarget.ESNext,
  allowNonTsExtensions: true,
  allowJs: true,
});

monaco.editor.defineTheme("studio-dark", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "6b7280", fontStyle: "italic" },
    { token: "keyword", foreground: "a78bfa" },
    { token: "string", foreground: "86efac" },
    { token: "number", foreground: "fbbf24" },
    { token: "type", foreground: "63b3ed" },
    { token: "function", foreground: "63b3ed" },
  ],
  colors: {
    "editor.background": "#0b0d12",
    "editor.foreground": "#e4e6eb",
    "editorLineNumber.foreground": "#4b5160",
    "editorLineNumber.activeForeground": "#9ca3af",
    "editor.lineHighlightBackground": "#ffffff0a",
    "editor.selectionBackground": "#63b3ed33",
    "editorCursor.foreground": "#63b3ed",
    "editorGutter.background": "#0b0d12",
    "editorWidget.background": "#14161fee",
    "editorWidget.border": "#ffffff14",
    "minimap.background": "#0d0f16",
    "scrollbarSlider.background": "#ffffff1f",
    "scrollbarSlider.hoverBackground": "#ffffff33",
  },
});

export { monaco };
