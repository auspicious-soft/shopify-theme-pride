/**
 * <scroll-slider>: arrows and progress bar for a scroll-snap track. Add
 * data-drag to let a mouse drag the track (touch and trackpads scroll natively)
 * and data-autoplay="<ms>" to move one card on every interval, back to the
 * start after the last. Autoplay waits while the slider is hidden, hovered,
 * focused or dragged, and is off with reduced motion. data-autoplay-hover keeps
 * it going under the mouse, a [data-autoplay-toggle] button pauses it, and
 * data-loop runs on from the last card to the first (equal-width cards only).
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

    this.resizeObserver = new ResizeObserver(() => {
      if (this.loop) this.fillLoop();
      this.schedule();
    });
    this.resizeObserver.observe(this.track);

    if (this.hasAttribute("data-drag")) this.setupDrag(signal);
    if (this.hasAttribute("data-loop")) this.setupLoop(signal);
    if (this.dataset.autoplay) this.setupAutoplay(signal);

    this.update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    clearInterval(this.autoplayTimer);
    clearTimeout(this.settleTimer);
    for (const clone of this.clones ?? []) clone.remove();
    cancelAnimationFrame(this.frame);
  }

  setupAutoplay(signal) {
    const delay = Number(this.dataset.autoplay);
    if (!delay || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const runsUnderMouse = this.hasAttribute("data-autoplay-hover");
    let paused = false;
    let touchedAt = -Infinity;
    const pause = () => (paused = true);
    const resume = () => (paused = false);
    if (runsUnderMouse) {
      // A swipe or drag gets a full interval before the next move.
      const touch = () => (touchedAt = performance.now());
      for (const type of ["pointerdown", "pointerup", "touchend"]) {
        this.track.addEventListener(type, touch, { passive: true, signal });
      }
    } else {
      this.addEventListener("pointerenter", pause, { signal });
      this.addEventListener("pointerleave", resume, { signal });
    }
    this.toggle = this.querySelector("[data-autoplay-toggle]");
    this.toggle?.addEventListener("click", () => this.setPlaying(this.stopped), { signal });
    this.addEventListener("focusin", (event) => {
      if (this.toggle?.contains(event.target)) resume();
      else if (!runsUnderMouse || event.target.matches(":focus-visible")) pause();
    }, { signal });
    this.addEventListener("focusout", (event) => {
      if (!this.contains(event.relatedTarget)) resume();
    }, { signal });

    this.autoplayTimer = setInterval(() => {
      const { scrollWidth, clientWidth } = this.track;
      // Hidden (a closed menu) or nothing to scroll: wait.
      if (paused || clientWidth === 0 || scrollWidth - clientWidth <= 1 || document.hidden) return;
      if (this.stopped || this.isBusy() || performance.now() - touchedAt < delay) return;
      if (this.loop) {
        this.wrap();
        const size = this.itemSize;
        const index = Math.round(Math.abs(this.track.scrollLeft) / size);
        this.scrollToOffset((index + 1) * size);
        return;
      }
      const atEnd = Math.abs(this.track.scrollLeft) >= scrollWidth - clientWidth - 1;
      if (atEnd) this.track.scrollTo({ left: 0 });
      else this.step(1);
    }, delay);
  }

  /** Off-screen, being dragged, or a video is in use. */
  isBusy() {
    const { top, bottom } = this.getBoundingClientRect();
    if (bottom <= 0 || top >= window.innerHeight || this.track.classList.contains("is-dragging")) return true;
    const active = document.activeElement;
    if (active?.tagName === "IFRAME" && this.track.contains(active)) return true;
    return [...this.track.querySelectorAll("video")].some((video) => !video.paused);
  }

  /** Starts or stops autoplay until the shopper changes it again. */
  setPlaying(playing) {
    this.stopped = !playing;
    if (!this.toggle) return;
    this.toggle.classList.toggle("is-paused", this.stopped);
    this.toggle.setAttribute("aria-label", this.stopped ? this.toggle.dataset.labelPlay : this.toggle.dataset.labelPause);
  }

  /** Loop: copies of the first cards follow the last one; once there, jump back unseen. */
  setupLoop(signal) {
    this.loop = true;
    this.originals = [...this.track.children];
    this.clones = [];
    this.track.addEventListener("scroll", () => {
      clearTimeout(this.settleTimer);
      this.settleTimer = setTimeout(() => this.wrap(), 120);
    }, { passive: true, signal });
    this.fillLoop();
  }

  get itemSize() {
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    return this.track.firstElementChild.getBoundingClientRect().width + gap;
  }

  /** Keeps just enough copies to fill the visible width, or none when every card fits. */
  fillLoop() {
    if (this.originals.length === 0 || this.track.clientWidth === 0) return;
    const size = this.itemSize;
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    const overflows = this.originals.length * size - gap > this.track.clientWidth + 1;
    const needed = overflows ? Math.min(Math.ceil((this.track.clientWidth + gap) / size), this.originals.length) : 0;
    while (this.clones.length > needed) this.clones.pop().remove();
    while (this.clones.length < needed) {
      const clone = this.originals[this.clones.length].cloneNode(true);
      clone.removeAttribute("data-media-id");
      clone.inert = true;
      clone.setAttribute("aria-hidden", "true");
      for (const element of clone.querySelectorAll("[id]")) element.removeAttribute("id");
      this.track.append(clone);
      this.clones.push(clone);
    }
  }

  wrap() {
    if (!this.clones.length || this.track.classList.contains("is-dragging")) return;
    const length = this.originals.length * this.itemSize;
    const position = Math.abs(this.track.scrollLeft);
    if (position >= length - 2) this.scrollToOffset(Math.max(position - length, 0), "instant");
  }

  scrollToOffset(offset, behavior = "auto") {
    const isRtl = getComputedStyle(this.track).direction === "rtl";
    this.track.scrollTo({ left: isRtl ? -offset : offset, behavior });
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
        // Pinned sections drive the track from the page scroll.
        if (getComputedStyle(track).overflowX === "hidden") return;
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
    if (this.toggle) this.toggle.hidden = max <= 1;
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
