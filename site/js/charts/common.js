// Shared chart helpers: motion and resize.

const reduce = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

// 300 ms, or none when the reader prefers reduced motion.
export function motionMs() {
  return reduce && reduce.matches ? 0 : 300;
}

const watched = new WeakMap();
let observer = null;

// Redraw a chart when its container changes width.
export function observeResize(el, redraw) {
  if (typeof ResizeObserver !== "function") return;
  if (!observer) {
    observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const rec = watched.get(entry.target);
        if (!rec) continue;
        const w = Math.floor(entry.contentRect.width);
        if (w && w !== rec.width) {
          rec.width = w;
          rec.redraw();
        }
      }
    });
  }
  const rec = watched.get(el);
  if (rec) {
    rec.redraw = redraw;
    return;
  }
  watched.set(el, { width: Math.floor(el.clientWidth), redraw });
  observer.observe(el);
}
