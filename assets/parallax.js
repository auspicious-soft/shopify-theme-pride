/**
 * <parallax-media data-strength="<percent>">: shared image parallax. The element drifts against the
 * scroll inside its clipping parent and is scaled so no edge shows. Off with reduced motion.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const items = new Set();
let queued = false;

function update() {
  queued = false;
  const viewport = window.innerHeight;
  for (const el of items) {
    const box = (el.parentElement || el).getBoundingClientRect();
    if (box.bottom < 0 || box.top > viewport) continue;
    // 0 when the parent enters at the bottom, 1 when it leaves at the top.
    const progress = Math.min(1, Math.max(0, (viewport - box.top) / (viewport + box.height)));
    const shift = (0.5 - progress) * 2 * el.strength;
    el.style.transform = `translate3d(0, ${shift.toFixed(2)}%, 0) scale(${(1 + (el.strength * 2) / 100).toFixed(3)})`;
  }
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(update);
}

function listen(on) {
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("scroll", schedule, { passive: true });
  window[method]("resize", schedule, { passive: true });
}

class ParallaxMedia extends HTMLElement {
  connectedCallback() {
    this.strength = Math.min(40, Math.max(0, Number(this.dataset.strength) || 0));
    if (!this.strength || reducedMotion.matches) return;
    if (items.size === 0) listen(true);
    items.add(this);
    this.style.willChange = "transform";
    schedule();
  }

  disconnectedCallback() {
    if (!items.delete(this)) return;
    if (items.size === 0) listen(false);
    this.style.removeProperty("transform");
    this.style.removeProperty("will-change");
  }
}

if (!customElements.get("parallax-media")) customElements.define("parallax-media", ParallaxMedia);
