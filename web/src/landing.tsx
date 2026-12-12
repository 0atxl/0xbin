import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { githubURL } from "./hosted";
import { terrain } from "./landscape";
import type { Theme } from "./theme";
import "./landing.css";

function Landscape({ day }: { day: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const time = useRef(0);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setPaused(motion.matches);
    motion.addEventListener("change", change);
    return () => motion.removeEventListener("change", change);
  }, []);
  useLayoutEffect(() => {
    const node = canvas.current!;
    let paint: ReturnType<typeof terrain>;
    let frame = 0,
      previous = 0,
      visible = true;
    function tick(now: number) {
      if (!paint || !visible || paused) return;
      if (now - previous >= 80) {
        time.current += Math.min(120, now - previous) / 1000;
        previous = now;
        paint(time.current);
      }
      frame = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      if (!visible) return;
      paint = terrain(node, day);
      paint?.(time.current);
      if (!paused) frame = requestAnimationFrame(tick);
    }
    const watch = new IntersectionObserver(([entry]) => {
      if (visible === entry.isIntersecting) return;
      visible = entry.isIntersecting;
      refresh();
    });
    const resize = new ResizeObserver(refresh);
    refresh();
    watch.observe(node);
    resize.observe(node);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
    };
  }, [day, paused]);
  return (
    <>
      <canvas aria-hidden="true" ref={canvas} />
      <div className="scene-caption">
        <div>
          <small>Example link</small>
          <div className="example-url">
            {location.hostname}/<b>{day ? "warm" : "quiet"}</b>
            <b>{day ? "golden" : "cosmic"}</b>
            <b>{day ? "dawn" : "comet"}</b>
          </div>
        </div>
        <button
          className="icon-button"
          type="button"
          onClick={() => setPaused(!paused)}
          data-tip={paused ? "Play landscape" : "Pause landscape"}
          aria-label={paused ? "Play landscape" : "Pause landscape"}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={paused ? "M6 3l10 7-10 7Z" : "M7 4v12M13 4v12"} />
          </svg>
        </button>
      </div>
    </>
  );
}

export default function Landing({
  theme,
  liveEnabled,
}: {
  theme: Theme;
  liveEnabled: boolean;
}) {
  const details = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sections = details.current!.children;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("revealed");
        observer.unobserve(entry.target);
      }
    });
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <main className="landing">
      <div className="horizon">
        <Landscape day={theme === "light"} />
        <div className="intro">
          <h1>
            <span>Paste it.</span>
            <br />
            <em>Let it fade.</em>
          </h1>
          <p>
            Turn text, code or logs into a temporary three‑word link. No account
            needed.
          </p>
          <div className="entry">
            <a href="/app">
              New paste{" "}
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3 10h14m-6-6 6 6-6 6" />
              </svg>
            </a>
            {liveEnabled && (
              <a href="/live">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="9" cy="8" r="3.5" />
                  <path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.5 3.5 0 0 1 0 6.5M18 14a5 5 0 0 1 4 5v1" />
                </svg>
                Edit together
              </a>
            )}
          </div>
        </div>
      </div>
      <div
        id="features"
        role="region"
        aria-label="Features"
        className="landing-details"
        ref={details}
      >
        <section>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 3h14M5 21h14M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4" />
          </svg>
          <h2>Choose an expiry</h2>
          <p>
            Share for an hour, a day or three days. Choose Once for a single
            reveal.
          </p>
        </section>
        <section>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <rect x="4" y="8" width="12" height="9" rx="2" />
            <path d="M7 8V6a3 3 0 0 1 6 0v2M10 12v1" />
          </svg>
          <h2>Encrypt in your browser</h2>
          <p>
            Pastes start unlisted. Turn on encryption to keep the contents
            hidden from the server.
          </p>
        </section>
        {liveEnabled && (
          <section>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 3l14 10-7 1-3 7zM16 16l4 5" />
            </svg>
            <h2>Edit together in Faintly Live</h2>
            <p>
              Invite others to a shared room for up to 24 hours. See changes as
              they happen.
            </p>
          </section>
        )}
      </div>
      <footer>
        <a href="/about">Who &amp; why</a>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href={githubURL} rel="noreferrer">
          Open source ↗
        </a>
      </footer>
    </main>
  );
}
