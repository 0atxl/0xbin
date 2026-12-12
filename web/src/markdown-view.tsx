import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  const synced = useRef<{ node: HTMLElement; top: number } | null>(null);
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
        if (
          synced.current?.node === node &&
          synced.current.top === node.scrollTop
        )
          return;
        const other = e.currentTarget.querySelector<HTMLElement>(
          node.matches(".md-reader") ? ".cm-scroller" : ".md-reader",
        );
        const range = node.scrollHeight - node.clientHeight;
        if (!other || range <= 0) return;
        other.scrollTop =
          (node.scrollTop / range) * (other.scrollHeight - other.clientHeight);
        synced.current = { node: other, top: other.scrollTop };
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
