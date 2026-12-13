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
  charts.add(el);
  observer.observe(el);
}

// Printing. The print layout is narrower than most screens, and a chart drawn
// at screen width would print scaled down, with 6 pt labels. Before printing,
// each chart is redrawn at its share of the printed width, so 12 px labels
// print at 9 pt. After printing, the width is released and the chart redraws.
const charts = new Set();
// Letter paper with 0.6 inch margins (css/print.css): 7.3 in at 96 px per inch.
export const PRINT_WIDTH = 700;

export function printWidth(boxWidth, mainWidth) {
  if (!boxWidth || !mainWidth) return 0;
  return Math.floor(PRINT_WIDTH * Math.min(1, boxWidth / mainWidth));
}

function eachChart(fn) {
  for (const el of charts) {
    if (!el.isConnected) {
      charts.delete(el);
      continue;
    }
    const rec = watched.get(el);
    if (rec) fn(el, rec);
  }
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("beforeprint", () => {
    eachChart((el, rec) => {
      const main = el.closest("main") || document.body;
      const w = printWidth(el.clientWidth, main.clientWidth);
      if (!w) return;
      el.style.width = `${w}px`;
      rec.width = w;
      rec.redraw();
    });
  });
  window.addEventListener("afterprint", () => {
    eachChart((el, rec) => {
      if (!el.style.width) return;
      el.style.width = "";
      rec.width = Math.floor(el.clientWidth);
      rec.redraw();
    });
  });
}
