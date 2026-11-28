/**
 * A small, dependency-free Markdown renderer covering the common subset used
 * in day-to-day notes and READMEs: headings, emphasis, inline code, fenced
 * code blocks, links, images, blockquotes, horizontal rules, and ordered /
 * unordered lists. It intentionally does not aim for full CommonMark
 * compliance, but every supported construct is fully implemented.
 */

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(text: string): string {
  let out = escapeHtml(text);

  // Images: ![alt](src)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, alt, src, title) => {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<img alt="${escapeHtml(alt)}" src="${escapeHtml(src)}"${titleAttr} />`;
  });

  // Links: [text](href)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_m, label, href, title) => {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<a href="${escapeHtml(href)}"${titleAttr} target="_blank" rel="noreferrer">${label}</a>`;
  });

  // Inline code: `code`
  out = out.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>');

  // Bold: **text** or __text__
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");

  // Italic: *text* or _text_
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/(?<![a-zA-Z0-9])_([^_]+)_(?![a-zA-Z0-9])/g, "<em>$1</em>");

  // Strikethrough: ~~text~~
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  return out;
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];

  let inCodeBlock = false;
  let codeBlockLines: string[] = [];
  let codeBlockLang = "";

  let listType: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listType) {
      html.push(listType === "ul" ? "</ul>" : "</ol>");
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;

    if (inCodeBlock) {
      if (/^```\s*$/.test(line)) {
        html.push(
          `<pre class="md-code-block"${codeBlockLang ? ` data-lang="${escapeHtml(codeBlockLang)}"` : ""}><code>${escapeHtml(
            codeBlockLines.join("\n")
          )}</code></pre>`
        );
        inCodeBlock = false;
        codeBlockLines = [];
        codeBlockLang = "";
      } else {
        codeBlockLines.push(line);
      }
      continue;
    }

    const fenceMatch = /^```(\S*)\s*$/.exec(line);
    if (fenceMatch) {
      closeList();
      inCodeBlock = true;
      codeBlockLang = fenceMatch[1] ?? "";
      continue;
    }

    if (/^\s*$/.test(line)) {
      closeList();
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length;
      html.push(`<h${level} class="md-h${level}">${renderInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      closeList();
      html.push(`<blockquote class="md-blockquote">${renderInline(line.replace(/^\s*>\s?/, ""))}</blockquote>`);
      continue;
    }

    if (/^\s*([-*_])\1\1+\s*$/.test(line)) {
      closeList();
      html.push("<hr class=\"md-hr\" />");
      continue;
    }

    const ulMatch = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        html.push("<ul class=\"md-ul\">");
        listType = "ul";
      }
      html.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        html.push("<ol class=\"md-ol\">");
        listType = "ol";
      }
      html.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p class="md-p">${renderInline(line)}</p>`);
  }

  if (inCodeBlock) {
    html.push(`<pre class="md-code-block"><code>${escapeHtml(codeBlockLines.join("\n"))}</code></pre>`);
  }
  closeList();

  return html.join("\n");
}
