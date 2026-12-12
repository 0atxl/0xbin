import { useEffect } from "react";

const steps = [
  [
    "Start with text",
    "Paste text or code into the editor. Add a title and choose a language if you like.",
  ],
  [
    "Choose a lifetime",
    "Keep the link for 1 hour, 1 day or 3 days. Once deletes the server copy after the first reveal or after 3 days unopened.",
  ],
  [
    "Decide who can read it",
    "Unlisted pastes are readable by anyone with the link. The lock encrypts in your browser. Share the entire link, including the key after #. The key never reaches the server.",
  ],
  [
    "Share your link",
    "Create copies the link and opens the viewer. For a one-time paste, leave the reveal to your recipient.",
  ],
];

export function Guide({
  step,
  move,
  sample,
}: {
  step: number;
  move: (step: number) => void;
  sample?: () => void;
}) {
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") move(0);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [move]);
  const [heading, tip] = steps[step - 1];
  const last = step === steps.length;
  return (
    <aside className="paste-guide" aria-label="Paste guide">
      <div aria-live="polite">
        <small>
          {step} / {steps.length}
        </small>
        <strong>{heading}</strong>
        <p>{tip}</p>
      </div>
      <div className="guide-actions">
        <button type="button" onClick={() => move(0)}>
          Skip
        </button>
        {step === 1 && sample && (
          <button
            type="button"
            onClick={() => {
              sample();
              move(2);
            }}
          >
            Try sample
          </button>
        )}
        {step > 1 && (
          <button type="button" onClick={() => move(step - 1)}>
            Back
          </button>
        )}
        <button type="button" onClick={() => move(last ? 0 : step + 1)}>
          {last ? "Done" : "Next"}
        </button>
      </div>
    </aside>
  );
}
