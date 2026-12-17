/**
 * Shared scroll slider: <scroll-slider> wraps any section whose items sit in
 * a native scroll-snap track (featured collection, Instagram).
 *
 * The track is a plain horizontal scroller, so touch, trackpad and keyboard
 * scrolling work without JavaScript. This element adds:
 * - previous / next buttons ([data-prev], [data-next]) that move one item;
 * - the progress bar ([data-progress]): --slider-thumb is the visible share,
 *   --slider-offset the position (styles: .slider-* in base.css);
 * - with data-focus, the item nearest the centre gets .is-focused.
 * The navigation ([data-nav]) stays hidden while every item fits.
 */

class ScrollSlider extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector("[data-track]");
    if (!this.track) return;

    this.nav = this.querySelector("[data-nav]");
    this.prev = this.querySelector("[data-prev]");
    this.next = this.querySelector("[data-next]");
    this.progress = this.querySelector("[data-progress]");
    this.focusMode = this.hasAttribute("data-focus");

    this.controller = new AbortController();
    const { signal } = this.controller;

    this.prev?.addEventListener("click", () => this.step(-1), { signal });
    this.next?.addEventListener("click", () => this.step(1), { signal });
    this.track.addEventListener("scroll", () => this.schedule(), { passive: true, signal });

    this.resizeObserver = new ResizeObserver(() => this.schedule());
    this.resizeObserver.observe(this.track);

    this.update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  get items() {
    return [...this.track.children];
  }

  /** Scrolls by one item (item width + gap), backwards for -1. */
  step(direction) {
    const item = this.track.firstElementChild;
    if (!item) return;
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    const isRtl = getComputedStyle(this.track).direction === "rtl";
    const distance = (item.getBoundingClientRect().width + gap) * direction;
    this.track.scrollBy({ left: isRtl ? -distance : distance });
  }

  schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update());
  }

  update() {
    const { scrollWidth, clientWidth } = this.track;
    const max = scrollWidth - clientWidth;
    // Math.abs: scrollLeft is negative in right-to-left layouts.
    const position = Math.min(Math.abs(this.track.scrollLeft), max);

    if (this.focusMode) this.updateFocus();

    if (this.nav) this.nav.hidden = max <= 1;
    if (max <= 1) return;

    const visible = clientWidth / scrollWidth;
    const ratio = max > 0 ? position / max : 0;
    if (this.progress) {
      this.progress.style.setProperty("--slider-thumb", `${visible * 100}%`);
      // translateX percentages are relative to the fill itself.
      this.progress.style.setProperty("--slider-offset", `${((1 - visible) / visible) * ratio * 100}%`);
    }

    if (this.prev) this.prev.disabled = position <= 1;
    if (this.next) this.next.disabled = position >= max - 1;
  }

  /** Marks the item whose centre is nearest the track's centre. */
  updateFocus() {
    const box = this.track.getBoundingClientRect();
    const centre = box.left + box.width / 2;
    let nearest = null;
    let best = Infinity;
    for (const item of this.items) {
      const rect = item.getBoundingClientRect();
      const distance = Math.abs(rect.left + rect.width / 2 - centre);
      if (distance < best) {
        best = distance;
        nearest = item;
      }
    }
    for (const item of this.items) item.classList.toggle("is-focused", item === nearest);
  }
}

if (!customElements.get("scroll-slider")) {
  customElements.define("scroll-slider", ScrollSlider);
}
