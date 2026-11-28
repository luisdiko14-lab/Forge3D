import { useMemo } from "react";
import { renderMarkdown } from "@/lib/markdown";

interface MarkdownPreviewProps {
  source: string;
}

export function MarkdownPreview({ source }: MarkdownPreviewProps) {
  const html = useMemo(() => renderMarkdown(source), [source]);

  return (
    <div className="h-full w-full overflow-y-auto border-l border-studio-border bg-[#0d0f16] px-8 py-6">
      <div
        className="md-preview max-w-3xl text-[13.5px] leading-relaxed text-studio-text/90"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
