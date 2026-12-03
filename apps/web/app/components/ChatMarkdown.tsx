"use client";

import type { ReactNode } from "react";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g);
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`;
    if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      return <code key={key}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      return <strong key={key}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length >= 2) {
      return <em key={key}>{token.slice(1, -1)}</em>;
    }
    const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a key={key} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
          {linkMatch[1]}
        </a>
      );
    }
    return token;
  });
}

function renderTextBlocks(block: string, keyPrefix: string): ReactNode[] {
  const lines = block.split("\n");
  const nodes: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2], `${keyPrefix}-h-${index}`);
      if (level === 1) nodes.push(<h3 key={`${keyPrefix}-${index}`}>{content}</h3>);
      else if (level === 2) nodes.push(<h4 key={`${keyPrefix}-${index}`}>{content}</h4>);
      else nodes.push(<h5 key={`${keyPrefix}-${index}`}>{content}</h5>);
      index++;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) {
        items.push(
          <li key={`${keyPrefix}-ul-${index}`}>
            {renderInline(lines[index].replace(/^[-*]\s+/, ""), `${keyPrefix}-uli-${index}`)}
          </li>,
        );
        index++;
      }
      nodes.push(<ul key={`${keyPrefix}-ulwrap-${index}`}>{items}</ul>);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index])) {
        items.push(
          <li key={`${keyPrefix}-ol-${index}`}>
            {renderInline(lines[index].replace(/^\d+\.\s+/, ""), `${keyPrefix}-oli-${index}`)}
          </li>,
        );
        index++;
      }
      nodes.push(<ol key={`${keyPrefix}-olwrap-${index}`}>{items}</ol>);
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^>\s?/, ""));
        index++;
      }
      nodes.push(
        <blockquote key={`${keyPrefix}-bq-${index}`}>
          {renderInline(quoteLines.join("\n"), `${keyPrefix}-bqi-${index}`)}
        </blockquote>,
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,3}\s+|[-*]\s+|\d+\.\s+|>\s?)/.test(lines[index])
    ) {
      paragraphLines.push(lines[index]);
      index++;
    }
    nodes.push(
      <p key={`${keyPrefix}-p-${index}`}>
        {renderInline(paragraphLines.join("\n"), `${keyPrefix}-pi-${index}`)}
      </p>,
    );
  }

  return nodes;
}

export default function ChatMarkdown({ content }: { content: string }) {
  const segments = content.split(/(```[\s\S]*?```)/g);
  return (
    <div className="sela-chat-markdown">
      {segments.map((segment, index) => {
        if (segment.startsWith("```") && segment.endsWith("```") && segment.length >= 6) {
          const inner = segment.slice(3, -3).replace(/^[A-Za-z0-9_-]+\r?\n/, "");
          return (
            <pre key={`code-${index}`}>
              <code>{inner}</code>
            </pre>
          );
        }
        return renderTextBlocks(segment, `seg-${index}`);
      })}
    </div>
  );
}
