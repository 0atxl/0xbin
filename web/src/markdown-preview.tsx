import {
  createElement,
  memo,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LanguageSupport } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import katex, { type KatexOptions } from "katex";
import "katex/dist/katex.min.css";
import {
  Marked,
  type MarkedToken,
  type Token,
  type TokenizerExtension,
} from "marked";
import { editorHighlightStyle } from "./highlight";
import { loadEditorLanguage, resolveLanguageAlias } from "./languages";
import "./markdown-preview.css";

type MathToken = {
  type: "blockMath" | "inlineMath";
  raw: string;
  text: string;
};

type MarkdownBlockToken = (MarkedToken | MathToken) & {
  sourceLine?: number;
};

export const katexRenderOptions: Readonly<KatexOptions> = {
  throwOnError: false,
  strict: false,
  trust: false,
  maxSize: 10,
  maxExpand: 200,
  output: "htmlAndMathml",
};

const blockMathExtension: TokenizerExtension = {
  name: "blockMath",
  level: "block",
  start(src: string) {
    return src.indexOf("$$");
  },
  tokenizer(src: string) {
    const singleLine = /^\$\$([^\n$]+?)\$\$(?:\n+|$)/.exec(src);
    if (singleLine) {
      return {
        type: "blockMath",
        raw: singleLine[0],
        text: singleLine[1].trim(),
      };
    }
    const multiLine = /^\$\$[ \t]*\n([\s\S]+?)\n\$\$[ \t]*(?:\n+|$)/.exec(src);
    if (multiLine) {
      return {
        type: "blockMath",
        raw: multiLine[0],
        text: multiLine[1].trim(),
      };
    }
    return undefined;
  },
};

const inlineMathExtension: TokenizerExtension = {
  name: "inlineMath",
  level: "inline",
  start(src: string) {
    return src.indexOf("$");
  },
  tokenizer(src: string) {
    const match = /^\$(?!\$)(?!\s)((?:\\\$|[^$\n`])+?)(?<!\s)\$(?!\$|\d)/.exec(
      src,
    );
    if (!match) return undefined;
    return {
      type: "inlineMath",
      raw: match[0],
      text: match[1],
    };
  },
};

const markdownLexer = new Marked({
  extensions: [blockMathExtension, inlineMathExtension],
});

export function tokenizeMarkdown(
  source: string,
): Array<MarkdownBlockToken & { sourceLine: number }> {
  const tokens = markdownLexer.lexer(source) as Array<MarkedToken | MathToken>;
  let line = 1;
  return tokens.map((token) => {
    const sourceLine = line;
    line += token.raw.match(/\n/g)?.length ?? 0;
    return { ...token, sourceLine };
  });
}

function MathExpression({
  tex,
  display,
  sourceLine,
}: {
  tex: string;
  display: boolean;
  sourceLine?: number;
}) {
  const containerRef = useRef<HTMLDivElement & HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      katex.render(tex, el, { ...katexRenderOptions, displayMode: display });
    } catch {
      el.textContent = tex;
    }
  }, [tex, display]);

  if (display) {
    return (
      <div
        ref={containerRef}
        className="md-math-block"
        data-source-line={sourceLine}
      />
    );
  }
  return <span ref={containerRef} className="md-math" />;
}

function CodeBlock({
  code,
  lang,
  sourceLine,
}: {
  code: string;
  lang: string;
  sourceLine?: number;
}) {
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
      void loadEditorLanguage(resolveLanguageAlias(lang))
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
    <div className="md-fence" data-source-line={sourceLine}>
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
function render(
  tokens: Array<Token | MathToken>,
  isTopLevel = false,
): ReactNode[] {
  return tokens.map((raw, key) => {
    const token = raw as MarkdownBlockToken;
    const sourceLine = isTopLevel ? token.sourceLine : undefined;
    switch (token.type) {
      case "heading":
        return createElement(
          "h" + token.depth,
          { key, "data-source-line": sourceLine },
          render(token.tokens),
        );
      case "paragraph":
        return (
          <p key={key} data-source-line={sourceLine}>
            {render(token.tokens)}
          </p>
        );
      case "blockquote":
        return (
          <blockquote key={key} data-source-line={sourceLine}>
            {render(token.tokens)}
          </blockquote>
        );
      case "strong":
      case "em":
      case "del":
        return createElement(token.type, { key }, render(token.tokens));
      case "list":
        return createElement(
          token.ordered ? "ol" : "ul",
          {
            key,
            start: token.start || undefined,
            "data-source-line": sourceLine,
          },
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
            sourceLine={sourceLine}
          />
        );
      case "codespan":
        return <code key={key}>{token.text}</code>;
      case "blockMath":
        return (
          <MathExpression
            key={key}
            tex={token.text}
            display
            sourceLine={sourceLine}
          />
        );
      case "inlineMath":
        return <MathExpression key={key} tex={token.text} display={false} />;
      case "br":
        return createElement("br", { key });
      case "hr":
        return createElement("hr", { key, "data-source-line": sourceLine });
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
          <div key={key} className="md-table" data-source-line={sourceLine}>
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
      return render(tokenizeMarkdown(source), true);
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
