import { useEffect, useRef } from "react";

// One overlay avoids clipping in scrolling toolbars and split panes.
// Each control keeps its own accessible name, independent of the visual hint.
export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current!;
    let target: HTMLElement | null = null;
    let timer: number | undefined;
    function hide() {
      clearTimeout(timer);
      target = null;
      tip.hidden = true;
    }
    function show(event: Event) {
      if (event instanceof PointerEvent && event.pointerType === "touch")
        return;
      const item = event.target;
      if (!(item instanceof Element)) return;
      if (event.type === "focusin" && !item.matches(":focus-visible")) return;
      const control = item.closest<HTMLElement>("[data-tip]");
      if (control === target) return;
      hide();
      if (!control) return;
      target = control;
      timer = window.setTimeout(
        () => {
          if (!control.isConnected || !control.dataset.tip) return;
          tip.textContent = control.dataset.tip;
          tip.hidden = false;
          const rect = control.getBoundingClientRect();
          const x = rect.left + (rect.width - tip.offsetWidth) / 2;
          const above = rect.top - tip.offsetHeight - 8;
          tip.style.left =
            Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8)) + "px";
          tip.style.top = (above >= 8 ? above : rect.bottom + 8) + "px";
        },
        event.type === "focusin" ? 80 : 380,
      );
    }
    function leave(event: PointerEvent) {
      if (
        target &&
        event.relatedTarget instanceof Node &&
        target.contains(event.relatedTarget)
      )
        return;
      hide();
    }
    const events = new AbortController();
    const options = { signal: events.signal, capture: true };
    document.addEventListener("pointerover", show, options);
    document.addEventListener("pointerout", leave, options);
    document.addEventListener("focusin", show, options);
    document.addEventListener("focusout", hide, options);
    document.addEventListener("pointerdown", hide, options);
    document.addEventListener("keydown", hide, options);
    document.addEventListener("scroll", hide, options);
    window.addEventListener("resize", hide, options);
    return () => {
      hide();
      events.abort();
    };
  }, []);
  return <div ref={ref} className="control-tip" aria-hidden="true" hidden />;
}
