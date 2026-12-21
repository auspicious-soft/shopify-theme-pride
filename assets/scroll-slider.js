/**
 * <scroll-slider>: arrows and progress bar for a scroll-snap track. Add
 * data-drag to let a mouse drag the track (touch and trackpads scroll natively)
 * and data-autoplay="<ms>" to move one card on every interval, back to the
 * start after the last. Autoplay waits while the slider is hidden, hovered,
 * focused or dragged, and is off with reduced motion.
 * [data-thumb] buttons (one per card, in order) jump to their card, and the one
 * in view gets aria-current.
 * data-marquee="<px per second>" glides without stopping and loops (equal-width
 * cards, no scroll snap); it waits for drags, swipes, keyboard focus and playing
 * videos, and a [data-marquee-toggle] button pauses it.
 */

class ScrollSlider extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector("[data-track]");
    if (!this.track) return;

    this.nav = this.querySelector("[data-nav]");
    this.prev = this.querySelector("[data-prev]");
    this.next = this.querySelector("[data-next]");
    this.progress = this.querySelector("[data-progress]");
    this.thumbs = [...this.querySelectorAll("[data-thumb]")];
    this.focusMode = this.hasAttribute("data-focus");

    this.controller = new AbortController();
    const { signal } = this.controller;

    this.prev?.addEventListener("click", () => this.step(-1), { signal });
    this.next?.addEventListener("click", () => this.step(1), { signal });
    this.track.addEventListener("scroll", () => this.schedule(), { passive: true, signal });
    this.thumbs.forEach((thumb, index) => thumb.addEventListener("click", () => this.goTo(index), { signal }));

    this.resizeObserver = new ResizeObserver(() => {
      if (this.originals) this.fillLoop();
      this.schedule();
    });
    this.resizeObserver.observe(this.track);

    if (this.hasAttribute("data-drag")) this.setupDrag(signal);
    if (this.dataset.marquee) this.setupMarquee(signal);
    if (this.dataset.autoplay) this.setupAutoplay(signal);

    this.update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    clearInterval(this.autoplayTimer);
    this.marqueeObserver?.disconnect();
    cancelAnimationFrame(this.marqueeFrame);
    for (const clone of this.clones ?? []) clone.remove();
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

  setupMarquee(signal) {
    const speed = Number(this.dataset.marquee);
    if (!speed || this.track.children.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const track = this.track;
    this.originals = [...track.children];
    this.clones = [];
    this.fillLoop();

    let held = false;
    let focused = false;
    let touchedAt = -Infinity;
    // The browser rounds scrollLeft, so the exact position is kept here; null while waiting.
    let position = null;
    const touch = () => {
      touchedAt = performance.now();
      position = null;
    };
    const release = () => {
      if (held) touch();
      held = false;
    };
    track.addEventListener("pointerdown", () => {
      held = true;
      touch();
    }, { signal });
    // A touch pan cancels the pointer while the finger is still down, so touch ends on touchend.
    window.addEventListener("pointerup", release, { signal });
    window.addEventListener("touchend", release, { passive: true, signal });
    window.addEventListener("touchcancel", release, { passive: true, signal });
    track.addEventListener("wheel", (event) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) touch();
    }, { passive: true, signal });
    // Swipe momentum: wait until the shopper's own scroll ends.
    track.addEventListener("scroll", () => {
      if (position === null) touchedAt = performance.now();
    }, { passive: true, signal });
    track.addEventListener("focusin", (event) => (focused = event.target.matches(":focus-visible")), { signal });
    track.addEventListener("focusout", () => (focused = false), { signal });

    this.toggle = this.querySelector("[data-marquee-toggle]");
    this.toggle?.addEventListener("click", () => this.setPlaying(this.stopped), { signal });

    let last = 0;
    const move = (now) => {
      this.marqueeFrame = requestAnimationFrame(move);
      const elapsed = Math.min(now - last, 50) / 1000;
      last = now;
      if (this.stopped || held || focused || performance.now() - touchedAt < 400 || this.isWatching()) {
        position = null;
        return;
      }
      position = ((position ?? Math.abs(track.scrollLeft)) + speed * elapsed) % this.loopLength;
      const isRtl = getComputedStyle(track).direction === "rtl";
      track.scrollTo({ left: isRtl ? -position : position, behavior: "instant" });
    };
    this.marqueeObserver = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(this.marqueeFrame);
      if (!entry.isIntersecting) return;
      // Lazy images beside the strip would pop in late.
      for (const image of track.querySelectorAll("img[loading='lazy']")) image.loading = "eager";
      this.marqueeFrame = requestAnimationFrame(move);
    });
    this.marqueeObserver.observe(this);
  }

  /** A video in the strip is playing or in use. */
  isWatching() {
    const active = document.activeElement;
    if (active?.tagName === "IFRAME" && this.track.contains(active)) return true;
    return [...this.track.querySelectorAll("video")].some((video) => !video.paused);
  }

  /** Starts or stops the marquee until the shopper changes it again. */
  setPlaying(playing) {
    this.stopped = !playing;
    if (!this.toggle) return;
    this.toggle.classList.toggle("is-paused", this.stopped);
    this.toggle.setAttribute("aria-label", this.stopped ? this.toggle.dataset.labelPlay : this.toggle.dataset.labelPause);
  }

  /** Copies of the first cards follow the last one and fill the visible width, so the jump back is unseen. */
  fillLoop() {
    const visible = this.track.clientWidth;
    if (visible === 0) return;
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    const size = this.originals[0].getBoundingClientRect().width + gap;
    this.loopLength = this.originals.length * size;
    const needed = Math.ceil((visible + gap) / size);
    while (this.clones.length > needed) this.clones.pop().remove();
    while (this.clones.length < needed) {
      const clone = this.originals[this.clones.length % this.originals.length].cloneNode(true);
      clone.removeAttribute("data-media-id");
      clone.inert = true;
      clone.setAttribute("aria-hidden", "true");
      for (const element of clone.querySelectorAll("[id]")) element.removeAttribute("id");
      this.track.append(clone);
      this.clones.push(clone);
    }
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
      if (this.originals) return;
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

  /** Scrolls to a card by its position. */
  goTo(index, behavior = "auto") {
    const first = this.track.firstElementChild;
    const item = this.track.children[index];
    if (!item) return;
    const isRtl = getComputedStyle(this.track).direction === "rtl";
    const edge = isRtl ? "right" : "left";
    const left = item.getBoundingClientRect()[edge] - first.getBoundingClientRect()[edge];
    this.track.scrollTo({ left, behavior });
  }

  /** Marks the thumbnail of the card in view and keeps it visible in its strip. */
  updateThumbs() {
    const width = this.track.firstElementChild?.getBoundingClientRect().width;
    if (!this.thumbs.length || !width) return;
    const gap = parseFloat(getComputedStyle(this.track).columnGap) || 0;
    const index = Math.round(Math.abs(this.track.scrollLeft) / (width + gap));
    if (index === this.thumbIndex || !this.thumbs[index]) return;
    this.thumbIndex = index;
    this.thumbs.forEach((thumb, i) => thumb.setAttribute("aria-current", String(i === index)));
    const strip = this.thumbs[index].parentElement;
    const box = strip.getBoundingClientRect();
    const thumb = this.thumbs[index].getBoundingClientRect();
    strip.scrollBy({
      left: thumb.left + thumb.width / 2 - (box.left + box.width / 2),
      top: thumb.top + thumb.height / 2 - (box.top + box.height / 2),
    });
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
    this.updateThumbs();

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
