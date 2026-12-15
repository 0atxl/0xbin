import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EditorView } from "@codemirror/view";
import "./markdown-view.css";

const Preview = lazy(() => import("./markdown-preview"));
export type MarkdownMode = "source" | "split" | "preview";
const storageKey = "faintly.markdown.view";

function preference(): MarkdownMode {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "split" || saved === "preview") return saved;
  } catch {
    /* Storage is optional. */
  }
  return "source";
}

const choices = [
  ["source", "Markdown source", "M7 5 2 10l5 5M13 5l5 5-5 5"],
  ["split", "Split Markdown view", "M2 3h16v14H2zM10 3v14"],
  [
    "preview",
    "Markdown preview",
    "M1 10q9-14 18 0-9 14-18 0ZM13 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  ],
] as const;

export function useMarkdownView(
  language: string | undefined,
  viewer = false,
  compact = false,
) {
  const [choice, setChoice] = useState<MarkdownMode>(() =>
    viewer ? "preview" : preference(),
  );
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width: 720px)").matches,
  );
  const enabled = language === "markdown";
  const single = narrow || compact;
  const mode: MarkdownMode =
    !enabled || (choice === "split" && single) ? "source" : choice;
  function select(next: MarkdownMode) {
    setChoice(next);
    if (!viewer)
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        /* Session only. */
      }
  }
  useEffect(() => {
    if (!enabled) return;
    const media = matchMedia("(max-width: 720px)");
    const resize = () => setNarrow(media.matches);
    resize();
    media.addEventListener("change", resize);
    const toggle = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        !e.shiftKey ||
        e.key.toLowerCase() !== "v" ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof Element &&
          e.target.closest(
            ".live-editor-pane:not(:has(.md-controls)) .cm-content",
          ) &&
          compact)
      )
        return;
      e.preventDefault();
      select(mode === "preview" ? "source" : "preview");
    };
    window.addEventListener("keydown", toggle);
    return () => {
      media.removeEventListener("change", resize);
      window.removeEventListener("keydown", toggle);
    };
  }, [enabled, mode, viewer, compact]);
  const controls = enabled && (
    <div className="md-controls" role="group" aria-label="Markdown view">
      {choices.map(([id, label, path]) =>
        single && id === "split" ? null : (
          <button
            className="icon-button"
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={mode === id}
            data-tip={id === "preview" ? label + " · Ctrl+Shift+V" : label}
            onClick={() => select(id)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ),
      )}
    </div>
  );
  return {
    mode,
    controls,
    select,
  };
}

type ScrollAnchor = {
  line: number;
  top: number;
};

function buildPreviewAnchors(
  reader: HTMLElement,
  totalLines: number,
  maxReaderScroll: number,
): ScrollAnchor[] {
  const readerRect = reader.getBoundingClientRect();
  const points: ScrollAnchor[] = [{ line: 1, top: 0 }];
  for (const el of reader.querySelectorAll<HTMLElement>("[data-source-line]")) {
    const line = Number(el.dataset.sourceLine);
    if (!Number.isFinite(line) || line <= 1) continue;
    const top = Math.max(
      0,
      el.getBoundingClientRect().top - readerRect.top + reader.scrollTop,
    );
    const prev = points[points.length - 1];
    if (line > prev.line && top >= prev.top) {
      points.push({ line, top });
    }
  }
  const endLine = totalLines + 1;
  const last = points[points.length - 1];
  if (endLine > last.line) {
    points.push({ line: endLine, top: Math.max(last.top, maxReaderScroll) });
  }
  return points;
}

function interpolateTop(points: ScrollAnchor[], line: number): number {
  if (line <= points[0].line) return points[0].top;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const next = points[i];
    if (line <= next.line) {
      const span = next.line - prev.line;
      if (span <= 0) return prev.top;
      return prev.top + ((line - prev.line) / span) * (next.top - prev.top);
    }
  }
  return points[points.length - 1].top;
}

function interpolateLine(points: ScrollAnchor[], top: number): number {
  if (top <= points[0].top) return points[0].line;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const next = points[i];
    if (top <= next.top) {
      const span = next.top - prev.top;
      if (span <= 0) return prev.line;
      return prev.line + ((top - prev.top) / span) * (next.line - prev.line);
    }
  }
  return points[points.length - 1].line;
}

function effectiveScrollRange(node: HTMLElement): number {
  const child = node.matches(".cm-scroller")
    ? node.querySelector<HTMLElement>(".cm-content")
    : node.querySelector<HTMLElement>("article");
  const bottomPadding = child
    ? Number.parseFloat(getComputedStyle(child).paddingBottom) || 0
    : 0;
  const adjusted = node.scrollHeight - node.clientHeight - bottomPadding;
  return adjusted > 0 ? adjusted : node.scrollHeight - node.clientHeight;
}

export function MarkdownSpace({
  mode,
  text,
  children,
}: {
  mode: MarkdownMode;
  text: string;
  children: ReactNode;
}) {
  const [share, setShare] = useState(50);
  const syncLockRef = useRef<{ target: HTMLElement; until: number } | null>(
    null,
  );
  function resize(value: number) {
    setShare(Math.round(Math.max(25, Math.min(75, value))));
  }
  return (
    <div
      className={"md-space md-" + mode}
      style={
        mode === "split"
          ? {
              gridTemplateColumns: `minmax(0, ${share}fr) 9px minmax(0, ${100 - share}fr)`,
            }
          : undefined
      }
      onScrollCapture={(e) => {
        if (mode !== "split" || !(e.target instanceof HTMLElement)) return;
        const node = e.target;
        if (!node.matches(".cm-scroller,.md-reader")) return;
        const lock = syncLockRef.current;
        if (lock && lock.target === node && performance.now() < lock.until) {
          return;
        }
        const fromPreview = node.matches(".md-reader");
        const other = e.currentTarget.querySelector<HTMLElement>(
          fromPreview ? ".cm-scroller" : ".md-reader",
        );
        if (!other) return;
        const maxOtherScroll = Math.max(
          0,
          other.scrollHeight - other.clientHeight,
        );
        const scroller = fromPreview ? other : node;
        const reader = fromPreview ? node : other;
        const view = EditorView.findFromDOM(scroller);
        const maxReaderScroll = Math.max(
          0,
          reader.scrollHeight - reader.clientHeight,
        );
        let targetTop: number | undefined;
        if (view) {
          const totalLines = view.state.doc.lines;
          const points = buildPreviewAnchors(
            reader,
            totalLines,
            maxReaderScroll,
          );
          if (points.length >= 2) {
            if (!fromPreview) {
              const block = view.lineBlockAtHeight(scroller.scrollTop);
              const line = view.state.doc.lineAt(block.from);
              const frac =
                block.height > 0
                  ? Math.max(
                      0,
                      Math.min(
                        1,
                        (scroller.scrollTop - block.top) / block.height,
                      ),
                    )
                  : 0;
              targetTop = interpolateTop(points, line.number + frac);
            } else {
              const exactLine = interpolateLine(points, reader.scrollTop);
              if (exactLine >= totalLines + 1) {
                targetTop = maxOtherScroll;
              } else {
                const lineNum = Math.max(
                  1,
                  Math.min(totalLines, Math.floor(exactLine)),
                );
                const frac = Math.max(0, exactLine - lineNum);
                const block = view.lineBlockAt(
                  view.state.doc.line(lineNum).from,
                );
                targetTop = block.top + frac * block.height;
              }
            }
          }
        }
        if (targetTop === undefined) {
          const range = effectiveScrollRange(node);
          if (range <= 0) return;
          targetTop = (node.scrollTop / range) * effectiveScrollRange(other);
        }
        syncLockRef.current = {
          target: other,
          until: performance.now() + 80,
        };
        other.scrollTop = Math.max(0, Math.min(maxOtherScroll, targetTop));
      }}
    >
      {children}
      {mode === "split" && (
        <div
          className="md-divider"
          role="separator"
          aria-label="Resize Markdown panes"
          aria-orientation="vertical"
          tabIndex={0}
          aria-valuemin={25}
          aria-valuemax={75}
          aria-valuenow={share}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const rect = e.currentTarget.parentElement!.getBoundingClientRect();
            resize(((e.clientX - rect.left) / rect.width) * 100);
          }}
          onDoubleClick={() => resize(50)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              resize(share + (e.key === "ArrowLeft" ? -5 : 5));
            }
          }}
        />
      )}
      {mode !== "source" && (
        <Suspense fallback={<p role="status">Loading preview…</p>}>
          <Preview text={text} />
        </Suspense>
      )}
    </div>
  );
}
