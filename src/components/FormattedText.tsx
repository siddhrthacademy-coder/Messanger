import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { InlineToken, parseFormattedBlocks } from '../utils/formatting';

interface FormattedTextProps {
  text: string;
  isOwn: boolean;
}

function renderInlineTokens(tokens: InlineToken[], isOwn: boolean): React.ReactNode {
  return tokens.map((token, index) => {
    switch (token.type) {
      case 'text':
        return (
          <React.Fragment key={index}>
            {token.value.split('\n').map((part, lineIdx, arr) => (
              <React.Fragment key={lineIdx}>
                {part}
                {lineIdx < arr.length - 1 && <br />}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      case 'bold':
        return (
          <strong key={index} className="font-semibold">
            {renderInlineTokens(token.children, isOwn)}
          </strong>
        );
      case 'italic':
        return (
          <em key={index} className="italic">
            {renderInlineTokens(token.children, isOwn)}
          </em>
        );
      case 'strike':
        return (
          <del key={index} className="line-through opacity-80">
            {renderInlineTokens(token.children, isOwn)}
          </del>
        );
      case 'code':
        return (
          <code
            key={index}
            className={`rounded px-1.5 py-0.5 font-mono text-[13px] ${
              isOwn
                ? 'bg-black/10 text-[#111b21] dark:bg-black/30 dark:text-emerald-50'
                : 'bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
            }`}
          >
            {token.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={index}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 ${
              isOwn
                ? 'text-[#027eb5] hover:text-[#005c4b] dark:text-[#53bdeb] dark:hover:text-white'
                : 'text-[#027eb5] hover:text-[#008069] dark:text-[#53bdeb] dark:hover:text-white'
            }`}
          >
            {token.label}
          </a>
        );
      default:
        return null;
    }
  });
}

function CodeBlockView({
  language,
  code,
  isOwn,
}: {
  language: string;
  code: string;
  isOwn: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className={`my-2 overflow-hidden rounded-xl border text-left ${
        isOwn
          ? 'border-teal-600/60 bg-slate-950 text-slate-100'
          : 'border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-700'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code snippet"
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words sm:whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function FormattedText({ text, isOwn }: FormattedTextProps) {
  const blocks = parseFormattedBlocks(text);

  return (
    <div className="space-y-2 text-sm leading-relaxed break-words">
      {blocks.map((block, index) => {
        if (block.type === 'paragraph') {
          return <p key={index}>{renderInlineTokens(block.tokens, isOwn)}</p>;
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={index}
              className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                isOwn
                  ? 'bg-black/10 text-[#111b21] dark:bg-black/25 dark:text-emerald-50'
                  : 'bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {renderInlineTokens(block.tokens, isOwn)}
            </blockquote>
          );
        }
        if (block.type === 'list') {
          return (
            <ul key={index} className="list-disc space-y-1 pl-5">
              {block.items.map((itemTokens, itemIdx) => (
                <li key={itemIdx}>{renderInlineTokens(itemTokens, isOwn)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'codeblock') {
          return (
            <CodeBlockView
              key={index}
              language={block.language}
              code={block.code}
              isOwn={isOwn}
            />
          );
        }
        return null;
      })}
    </div>
  );
}
