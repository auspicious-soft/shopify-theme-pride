/**
 * Instagram section (sections/instagram.liquid).
 *
 * Wave, Clothesline, Two rows and Collage are CSS-only loops. This element
 * drives the two styles that need script:
 * - Curve: moves the strip and bends it into an arc, so photos dip and lean
 *   outwards towards the edges (--curve-y, --curve-r on each photo).
 * - Card stack: a fanned deck (--pos on each photo, 0 = on top); the top
 *   photo flicks away to the back on a timer and with the arrows.
 * Both pause on hover, on keyboard focus and off screen, and never move for
 * visitors who prefer reduced motion.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

class InstagramGallery extends HTMLElement {
  connectedCallback() {
    this.style_ = this.dataset.style;
    if (this.style_ !== "curve" && this.style_ !== "stack") return;

    this.track = this.querySelector("[data-track]");
    if (!this.track) return;
    this.items = [...this.track.children];
    this.secondsPerPhoto = Number(this.dataset.secondsPerPhoto) || 4;
    this.state = { hovered: false, focused: false, visible: true };

    this.controller = new AbortController();
    const { signal } = this.controller;
    this.addEventListener("pointerenter", () => (this.state.hovered = true), { signal });
    this.addEventListener("pointerleave", () => (this.state.hovered = false), { signal });
    this.addEventListener("focusin", () => (this.state.focused = true), { signal });
    this.addEventListener("focusout", (event) => {
      if (!this.contains(event.relatedTarget)) this.state.focused = false;
    }, { signal });

    this.observer = new IntersectionObserver(([entry]) => {
      this.state.visible = entry.isIntersecting;
    });
    this.observer.observe(this);

    if (this.style_ === "curve") this.startCurve(signal);
    else this.startStack(signal);
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.frame);
    clearInterval(this.timer);
  }

  get paused() {
    const { hovered, focused, visible } = this.state;
    return hovered || focused || !visible || reducedMotion.matches || document.hidden;
  }

  /* ---------- Curve ---------- */

  startCurve() {
    this.offset = 0;
    this.measure();
    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(this);

    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!this.paused && this.setWidth > 0) {
        this.offset = (this.offset + this.speed * dt) % this.setWidth;
        this.track.style.translate = `${-this.offset}px 0`;
      }
      this.bend();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Caches sizes so each frame only does arithmetic, never layout reads. */
  measure() {
    const first = this.items[0];
    if (!first) return;
    const gap = parseFloat(getComputedStyle(first).marginInlineEnd) || 0;
    this.itemWidth = first.offsetWidth;
    this.speed = (this.itemWidth + gap) / this.secondsPerPhoto;
    this.setWidth = this.track.scrollWidth / (Number(getComputedStyle(this).getPropertyValue("--ig-repeats")) || 1);
    this.stageWidth = this.track.parentElement.clientWidth;
    this.lefts = this.items.map((item) => item.offsetLeft);
  }

  bend() {
    if (!this.lefts) return;
    const half = this.stageWidth / 2;
    const depth = Math.min(this.stageWidth * 0.06, 70);
    this.items.forEach((item, i) => {
      const centre = this.lefts[i] - this.offset + this.itemWidth / 2;
      const d = Math.max(-1.6, Math.min(1.6, (centre - half) / half));
      item.style.setProperty("--curve-y", `${(d * d * depth).toFixed(1)}px`);
      item.style.setProperty("--curve-r", `${(d * 9).toFixed(2)}deg`);
    });
  }

  /* ---------- Card stack ---------- */

  startStack(signal) {
    this.order = this.items.map((_, i) => i);
    this.apply();
    this.querySelector("[data-next]")?.addEventListener("click", () => this.flip(1), { signal });
    this.querySelector("[data-prev]")?.addEventListener("click", () => this.flip(-1), { signal });
    this.timer = setInterval(() => {
      if (!this.paused) this.flip(1);
    }, this.secondsPerPhoto * 1000);
  }

  apply() {
    this.items.forEach((item, i) => {
      const pos = this.order.indexOf(i);
      item.style.setProperty("--pos", String(pos));
      item.classList.toggle("is-front", pos === 0);
      const card = item.querySelector(".instagram__card");
      if (pos === 0) {
        item.removeAttribute("aria-hidden");
        card?.removeAttribute("tabindex");
      } else {
        item.setAttribute("aria-hidden", "true");
        if (card?.matches("a")) card.setAttribute("tabindex", "-1");
      }
    });
  }

  /** 1: the top photo flicks away to the back. -1: the back photo returns. */
  flip(direction) {
    if (this.items.length < 2 || this.busy) return;
    if (direction < 0) {
      this.order.unshift(this.order.pop());
      this.apply();
      return;
    }
    const top = this.items[this.order[0]];
    const duration = reducedMotion.matches ? 0 : parseFloat(getComputedStyle(this).getPropertyValue("--ig-flip")) || 500;
    this.busy = true;
    top.classList.add("is-leaving");
    setTimeout(() => {
      top.classList.remove("is-leaving");
      this.order.push(this.order.shift());
      this.apply();
      this.busy = false;
    }, duration);
  }
}

if (!customElements.get("instagram-gallery")) {
  customElements.define("instagram-gallery", InstagramGallery);
}
