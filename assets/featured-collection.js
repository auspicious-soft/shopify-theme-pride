/**
 * Featured collection slider (sections/featured-collection.liquid).
 *
 * The track is a native scroll-snap list, so touch, trackpad and keyboard
 * scrolling work without JavaScript. This element adds the previous / next
 * buttons (one card per press) and keeps the progress bar in step with the
 * scroll position. The navigation stays hidden while every card fits.
 */

class FeaturedCollection extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector("[data-track]");
    this.nav = this.querySelector("[data-nav]");
    if (!this.track || !this.nav) return;

    this.prev = this.nav.querySelector("[data-prev]");
    this.next = this.nav.querySelector("[data-next]");
    this.progress = this.nav.querySelector("[data-progress]");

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

  /** Scrolls by one card (card width + gap), backwards for -1. */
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

    this.nav.hidden = max <= 1;
    if (this.nav.hidden) return;

    const visible = clientWidth / scrollWidth;
    const ratio = max > 0 ? position / max : 0;
    if (this.progress) {
      this.progress.style.setProperty("--fc-thumb", `${visible * 100}%`);
      // translateX percentages are relative to the fill itself.
      this.progress.style.setProperty("--fc-offset", `${((1 - visible) / visible) * ratio * 100}%`);
    }

    if (this.prev) this.prev.disabled = position <= 1;
    if (this.next) this.next.disabled = position >= max - 1;
  }
}

if (!customElements.get("featured-collection")) {
  customElements.define("featured-collection", FeaturedCollection);
}
