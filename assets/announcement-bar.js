/**
 * Announcement bar slider (sections/announcement-bar.liquid).
 *
 * Progressive enhancement: the server renders the first announcement visible
 * and the controls hidden, so the bar reads correctly without JavaScript. This
 * element reveals the controls and rotates the slides. As a custom element it
 * sets itself up again whenever the theme editor re-renders the section.
 *
 * Auto-rotation pauses on hover, on keyboard focus, while the tab is hidden,
 * while a block is selected in the theme editor, and from the pause button.
 * It never starts on its own for visitors who prefer reduced motion.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

class AnnouncementBar extends HTMLElement {
  connectedCallback() {
    if (this.dataset.mode !== "slider") return;

    this.slides = [...this.querySelectorAll("[data-announcement-slide]")];
    if (this.slides.length < 2) return;

    this.region = this.querySelector(".announcement-bar__slides");
    this.dots = [...this.querySelectorAll("[data-announcement-dot]")];
    this.pauseButton = this.querySelector("[data-announcement-pause]");
    this.autoplay = this.hasAttribute("data-autoplay");
    this.interval = Number(this.dataset.interval) || 5000;
    this.index = 0;
    this.timer = null;
    this.state = {
      userPaused: reducedMotion.matches,
      hovered: false,
      focused: false,
      editor: false,
    };

    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;

    for (const slide of this.slides) slide.hidden = false;
    for (const control of this.querySelectorAll(
      "[data-announcement-prev], [data-announcement-next], [data-announcement-pause], [data-announcement-dots]",
    )) {
      control.hidden = false;
    }
    this.classList.add("is-enhanced");

    this.querySelector("[data-announcement-prev]")?.addEventListener(
      "click",
      () => this.go(this.index - 1, true),
      { signal },
    );
    this.querySelector("[data-announcement-next]")?.addEventListener(
      "click",
      () => this.go(this.index + 1, true),
      { signal },
    );
    for (const dot of this.dots) {
      dot.addEventListener(
        "click",
        () => this.go(Number(dot.dataset.announcementDot), true),
        { signal },
      );
    }
    this.pauseButton?.addEventListener(
      "click",
      () => {
        this.state.userPaused = !this.state.userPaused;
        this.update();
      },
      { signal },
    );

    this.addEventListener("pointerenter", () => this.set("hovered", true), {
      signal,
    });
    this.addEventListener("pointerleave", () => this.set("hovered", false), {
      signal,
    });
    this.addEventListener("focusin", () => this.set("focused", true), {
      signal,
    });
    this.addEventListener(
      "focusout",
      (event) => {
        if (!this.contains(event.relatedTarget)) this.set("focused", false);
      },
      { signal },
    );
    document.addEventListener("visibilitychange", () => this.update(), {
      signal,
    });

    // Theme editor: show the selected announcement and hold it there.
    document.addEventListener(
      "shopify:block:select",
      (event) => {
        const slide = this.slides.findIndex(
          (s) => s.contains(event.target) || s === event.target,
        );
        if (slide === -1) return;
        this.state.editor = true;
        this.go(slide, false);
      },
      { signal },
    );
    document.addEventListener(
      "shopify:block:deselect",
      (event) => {
        if (!this.contains(event.target)) return;
        this.set("editor", false);
      },
      { signal },
    );

    this.go(0, false);
  }

  disconnectedCallback() {
    this.controller?.abort();
    clearTimeout(this.timer);
  }

  set(key, value) {
    this.state[key] = value;
    this.update();
  }

  get running() {
    const { userPaused, hovered, focused, editor } = this.state;
    return (
      this.autoplay &&
      !userPaused &&
      !hovered &&
      !focused &&
      !editor &&
      !document.hidden
    );
  }

  /** Show slide `index` (wrapping). `fromUser` announces it to screen readers. */
  go(index, fromUser) {
    const count = this.slides.length;
    this.index = (index + count) % count;

    this.slides.forEach((slide, i) => {
      const active = i === this.index;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
    });
    this.dots.forEach((dot, i) => {
      if (i === this.index) dot.setAttribute("aria-current", "true");
      else dot.removeAttribute("aria-current");
    });

    if (fromUser) this.region.setAttribute("aria-live", "polite");
    this.update();
  }

  /** Restart the rotation timer to match the current pause state. */
  update() {
    clearTimeout(this.timer);
    const running = this.running;

    // Rotating content must not interrupt screen readers.
    if (running) this.region.setAttribute("aria-live", "off");

    if (this.pauseButton) {
      const paused = this.state.userPaused;
      this.pauseButton.classList.toggle("is-paused", paused);
      this.pauseButton.setAttribute(
        "aria-label",
        paused
          ? this.pauseButton.dataset.labelPlay
          : this.pauseButton.dataset.labelPause,
      );
    }

    if (running) {
      this.timer = setTimeout(
        () => this.go(this.index + 1, false),
        this.interval,
      );
    }
  }
}

if (!customElements.get("announcement-bar")) {
  customElements.define("announcement-bar", AnnouncementBar);
}
