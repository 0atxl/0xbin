import {
  createElement,
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LanguageSupport } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import { marked, type MarkedToken, type Token } from "marked";
import { editorHighlightStyle } from "./highlight";
import { loadEditorLanguage } from "./languages";
import "./markdown-preview.css";

const aliases = new Map([
  ["js", "javascript"],
  ["ts", "typescript"],
  ["py", "python"],
  ["c++", "cpp"],
  ["rs", "rust"],
  ["md", "markdown"],
]);

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [highlight, setHighlight] = useState<{
    source: string;
    lang: string;
    nodes: ReactNode[];
  }>();
  const [status, setStatus] = useState("Copy code");
  useEffect(() => {
    if (status === "Copy code") return;
    const timer = setTimeout(() => setStatus("Copy code"), 1700);
    return () => clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    let active = true;
    if (lang)
      void loadEditorLanguage(aliases.get(lang) ?? lang)
        .then((support) => {
          if (!active || !(support instanceof LanguageSupport)) return;
          const nodes: ReactNode[] = [];
          let pos = 0;
          highlightTree(
            support.language.parser.parse(code),
            editorHighlightStyle,
            (from, to, classes) => {
              nodes.push(
                code.slice(pos, from),
                <span key={from} className={classes}>
                  {code.slice(from, to)}
                </span>,
              );
              pos = to;
            },
          );
          nodes.push(code.slice(pos));
          setHighlight({ source: code, lang, nodes });
        })
        .catch(() => {
          /* Keep the original text if highlighting fails. */
        });
    return () => {
      active = false;
    };
  }, [code, lang]);
  return (
    <div className="md-fence">
      <div>
        <span>{lang || "text"}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setStatus("Copied");
            } catch {
              setStatus("Copy failed");
            }
          }}
          aria-live="polite"
        >
          {status}
        </button>
      </div>
      <pre>
        <code>
          {highlight?.source === code && highlight.lang === lang
            ? highlight.nodes
            : code}
        </code>
      </pre>
    </div>
  );
}

// Only use the lexer. Build a fixed set of React elements, never HTML from the paste.
function render(tokens: Token[]): ReactNode[] {
  return tokens.map((raw, key) => {
    const token = raw as MarkedToken;
    switch (token.type) {
      case "heading":
        return createElement("h" + token.depth, { key }, render(token.tokens));
      case "paragraph":
        return <p key={key}>{render(token.tokens)}</p>;
      case "blockquote":
        return <blockquote key={key}>{render(token.tokens)}</blockquote>;
      case "strong":
      case "em":
      case "del":
        return createElement(token.type, { key }, render(token.tokens));
      case "list":
        return createElement(
          token.ordered ? "ol" : "ul",
          { key, start: token.start || undefined },
          render(token.items),
        );
      case "list_item":
        return (
          <li key={key} className={token.task ? "md-task" : undefined}>
            {render(token.tokens)}
          </li>
        );
      case "checkbox":
        return (
          <input
            key={key}
            type="checkbox"
            aria-label="Task"
            disabled
            checked={token.checked}
          />
        );
      case "code":
        return (
          <CodeBlock
            key={key}
            lang={token.lang?.split(/\s/)[0].toLowerCase() ?? ""}
            code={token.text}
          />
        );
      case "codespan":
        return <code key={key}>{token.text}</code>;
      case "br":
      case "hr":
        return createElement(token.type, { key });
      case "link":
        return /^https?:\/\//i.test(token.href) ? (
          <a
            key={key}
            target="_blank"
            rel="noreferrer noopener nofollow"
            href={token.href}
          >
            {render(token.tokens)}
          </a>
        ) : (
          render(token.tokens)
        );
      case "image":
        return (
          <span key={key} className="md-image">
            [Image: {token.text || "hidden"}]
          </span>
        );
      case "table":
        return (
          <div key={key} className="md-table">
            <table>
              <thead>
                <tr>
                  {token.header.map((cell, i) => (
                    <th key={i} style={{ textAlign: cell.align ?? "left" }}>
                      {render(cell.tokens)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {token.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (
                      <td key={j} style={{ textAlign: cell.align ?? "left" }}>
                        {render(cell.tokens)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "text":
        return token.tokens ? render(token.tokens) : token.text;
      case "html":
      case "escape":
        return token.text;
      case "space":
      case "def":
        return null;
    }
  });
}

export default memo(function MarkdownPreview({ text }: { text: string }) {
  const source = useDeferredValue(text);
  const content = useMemo(() => {
    if (!source.trim())
      return (
        <p className="md-empty">
          Choose the source icon to start writing Markdown.
        </p>
      );
    try {
      return render(marked.lexer(source));
    } catch {
      return <pre>{source}</pre>;
    }
  }, [source]);
  return (
    <div
      className="md-reader"
      tabIndex={0}
      role="region"
      aria-label="Rendered Markdown"
    >
      <article>{content}</article>
    </div>
  );
});
