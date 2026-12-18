/**
 * <scroll-slider>: arrows and progress bar for a scroll-snap track. Add
 * data-drag to let a mouse drag the track (touch and trackpads scroll natively)
 * and data-autoplay="<ms>" to move one card on every interval, back to the
 * start after the last. Autoplay waits while the slider is hidden, hovered,
 * focused or dragged, and is off with reduced motion.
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

    if (this.hasAttribute("data-drag")) this.setupDrag(signal);
    if (this.dataset.autoplay) this.setupAutoplay(signal);

    this.update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    clearInterval(this.autoplayTimer);
    cancelAnimationFrame(this.frame);
  }

  setupAutoplay(signal) {
    const delay = Number(this.dataset.autoplay);
    if (!delay || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let paused = false;
    const pause = () => (paused = true);
    const resume = () => (paused = false);
    this.addEventListener("pointerenter", pause, { signal });
    this.addEventListener("pointerleave", resume, { signal });
    this.addEventListener("focusin", pause, { signal });
    this.addEventListener("focusout", (event) => {
      if (!this.contains(event.relatedTarget)) resume();
    }, { signal });

    this.autoplayTimer = setInterval(() => {
      const { scrollWidth, clientWidth } = this.track;
      // Hidden (a closed menu) or nothing to scroll: wait.
      if (paused || clientWidth === 0 || scrollWidth - clientWidth <= 1 || document.hidden) return;
      const atEnd = Math.abs(this.track.scrollLeft) >= scrollWidth - clientWidth - 1;
      if (atEnd) this.track.scrollTo({ left: 0 });
      else this.step(1);
    }, delay);
  }

  /** Mouse drag: scroll with the pointer, snap again on release, and swallow the click that ends a drag. */
  setupDrag(signal) {
    const track = this.track;
    let startX = 0;
    let startScroll = 0;
    let moved = false;
    let pointerId = null;

    track.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
    track.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        if (track.scrollWidth <= track.clientWidth + 1) return;
        pointerId = event.pointerId;
        startX = event.clientX;
        startScroll = track.scrollLeft;
        moved = false;
      },
      { signal },
    );
    track.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointerId) return;
        const distance = event.clientX - startX;
        if (!moved && Math.abs(distance) < 5) return;
        if (!moved) {
          moved = true;
          track.setPointerCapture(pointerId);
          track.classList.add("is-dragging");
        }
        track.scrollLeft = startScroll - distance;
      },
      { signal },
    );
    const end = (event) => {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (!moved) return;
      track.classList.remove("is-dragging");
      // Snap to the nearest card once the snap rules are back.
      const item = track.firstElementChild;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const size = item ? item.getBoundingClientRect().width + gap : 0;
      if (size) track.scrollTo({ left: Math.round(track.scrollLeft / size) * size });
    };
    track.addEventListener("pointerup", end, { signal });
    track.addEventListener("pointercancel", end, { signal });
    track.addEventListener(
      "click",
      (event) => {
        if (!moved) return;
        event.preventDefault();
        event.stopPropagation();
        moved = false;
      },
      { capture: true, signal },
    );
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
