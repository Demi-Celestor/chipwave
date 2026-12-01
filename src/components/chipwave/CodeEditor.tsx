"use client";
/**
 * CHIPWAVE — code editor for the Forge.
 *
 * A textarea with a transparent caret layer over a syntax-highlighted
 * <pre>, plus a line-number gutter. No heavy editor dependency; scroll,
 * tab handling and error-line marking included.
 */
import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";

const MNEMONICS = new Set([
  "cls", "ret", "sys", "jp", "jmp", "call", "se", "sne", "ld", "mov", "add",
  "or", "and", "xor", "sub", "subn", "shr", "shl", "rnd", "drw", "skp", "sknp",
]);
const DIRECTIVES = new Set([".org", ".byte", ".db", ".equ", "org", "byte", "db", "equ"]);
const SPECIALS = new Set(["i", "dt", "st", "k", "f", "b", "[i]"]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function highlightChipwaveAsm(src: string): string {
  const lines = src.split("\n");
  return lines
    .map((line) => {
      // comment first (but not inside char literals)
      let code = line;
      let comment = "";
      let inChar = false;
      for (let k = 0; k < code.length; k++) {
        if (code[k] === "'" && (k === 0 || code[k - 1] !== "\\")) inChar = !inChar;
        if (code[k] === ";" && !inChar) {
          comment = code.slice(k);
          code = code.slice(0, k);
          break;
        }
      }
      const highlighted = escapeHtml(code).replace(
        /([A-Za-z_.][\w.]*)|('.*?'|0[xX][0-9a-fA-F]+|%[01]+|0[bB][01]+|\b\d+\b)|(\S+)|(\s+)/g,
        (match, word, num, other, ws) => {
          if (ws) return match;
          if (num) return `<span class="cw-tok-num">${match}</span>`;
          if (word) {
            const bare = word.replace(/:$/, "").toLowerCase();
            if (word.endsWith(":")) return `<span class="cw-tok-label">${match}</span>`;
            if (DIRECTIVES.has(bare)) return `<span class="cw-tok-directive">${match}</span>`;
            if (MNEMONICS.has(bare)) return `<span class="cw-tok-mn">${match}</span>`;
            if (SPECIALS.has(bare)) return `<span class="cw-tok-reg">${match}</span>`;
            if (/^v[0-9a-fA-F]$/i.test(bare)) return `<span class="cw-tok-reg">${match}</span>`;
            return `<span class="cw-tok-str">${match}</span>`;
          }
          if (other === "[i]" || other === "[I]") return `<span class="cw-tok-reg">${match}</span>`;
          if (other === ",") return match;
          return escapeHtml(other ?? match);
        },
      );
      return highlighted + (comment ? `<span class="cw-tok-comment">${escapeHtml(comment)}</span>` : "");
    })
    .join("\n");
}

interface Props {
  value: string;
  onChange: (v: string) => void;
  errorLines?: Set<number>;
  onCursorLine?: (line: number) => void;
  className?: string;
}

export function CodeEditor({ value, onChange, errorLines, onCursorLine, className }: Props) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lineCount = useMemo(() => value.split("\n").length, [value]);
  const highlighted = useMemo(() => highlightChipwaveAsm(value), [value]);

  const syncScroll = () => {
    const ta = taRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
  };

  useEffect(syncScroll, [value]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    if (e.key === "Tab") {
      e.preventDefault();
      const s = ta.selectionStart;
      const next = value.slice(0, s) + "  " + value.slice(ta.selectionEnd);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 2;
      });
    }
    if (e.key === "Enter") {
      // keep leading indentation
      e.preventDefault();
      const s = ta.selectionStart;
      const lineStart = value.lastIndexOf("\n", s - 1) + 1;
      const indentMatch = /^[ \t]*/.exec(value.slice(lineStart, s));
      const indent = indentMatch ? indentMatch[0] : "";
      const next = value.slice(0, s) + "\n" + indent + value.slice(ta.selectionEnd);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 1 + indent.length;
      });
    }
  };

  return (
    <div className={cn("cw-editor-wrap relative flex overflow-hidden rounded-lg border border-edge bg-canvas", className)}>
      {/* gutter (visual only — pointer-events pass through to the textarea) */}
      <div
        ref={gutterRef}
        className="cw-editor-gutter pointer-events-none absolute left-0 top-0 z-10 h-full shrink-0 overflow-hidden border-r border-edge bg-surface py-3 text-right"
        style={{ width: 44 }}
        aria-hidden
      >
        {Array.from({ length: lineCount }, (_, k) => (
          <div
            key={k}
            className={cn(
              "px-2",
              errorLines?.has(k + 1) ? "bg-danger/20 text-danger" : "text-faint",
            )}
          >
            {k + 1}
          </div>
        ))}
      </div>
      {/* highlight layer */}
      <pre
        ref={preRef}
        className="cw-editor-highlight m-0 flex-1 overflow-hidden px-3 py-3 pl-[60px] text-ink"
        aria-hidden
        dangerouslySetInnerHTML={{ __html: highlighted + "\n" }}
      />
      {/* input layer */}
      <textarea
        ref={taRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={syncScroll}
        onKeyDown={onKeyDown}
        onClick={() => {
          const ta = taRef.current;
          if (!ta || !onCursorLine) return;
          const before = value.slice(0, ta.selectionStart);
          onCursorLine(before.split("\n").length);
        }}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="cw-editor-textarea absolute inset-0 h-full w-full overflow-auto border-0 bg-transparent px-3 py-3 pl-[60px] outline-none"
        aria-label="CHIPWAVE assembly source"
      />
    </div>
  );
}
