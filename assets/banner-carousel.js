/**
 * Banner carousel (sections/banner-carousel.liquid).
 *
 * Progressive enhancement: the server renders every slide, with the first
 * visible. The section's Transition setting (data-transition) picks the
 * effect, all drawn in CSS: "slide" moves the track, while the others
 * stack the slides and swap the is-active / is-leaving classes.
 * data-direction tells the CSS which way to move.
 * This element changes slides when a thumbnail is clicked,
 * updates the side counter and progress bar, and supports swiping and the
 * arrow keys on the thumbnails. Inactive slides are hidden from assistive
 * technology and made inert.
 *
 * Optional autoplay pauses on hover, on keyboard focus, while the tab is
 * hidden and from the pause button, and never starts for visitors who
 * prefer reduced motion. In the theme editor, selecting a slide block shows
 * that slide.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

class BannerCarousel extends HTMLElement {
  connectedCallback() {
    this.slides = [...this.querySelectorAll("[data-slide]")];
    if (this.slides.length < 2) return;

    this.track = this.querySelector("[data-track]");
    this.thumbs = [...this.querySelectorAll("[data-thumb]")];
    this.current = this.querySelector("[data-current]");
    this.progress = this.querySelector("[data-progress]");
    this.pauseButton = this.querySelector("[data-pause]");
    this.index = 0;
    this.interval = Number(this.dataset.interval) || 6000;
    this.state = { userPaused: reducedMotion.matches, hovered: false, focused: false, editor: false };

    this.controller = new AbortController();
    const { signal } = this.controller;

    for (const thumb of this.thumbs) {
      thumb.addEventListener("click", () => this.go(Number(thumb.dataset.thumb), true), { signal });
      thumb.addEventListener("keydown", (event) => this.onThumbKeydown(event), { signal });
    }

    this.addSwipe(signal);
    this.preloadSlides(signal);

    if (this.hasAttribute("data-autoplay")) {
      if (this.pauseButton) {
        this.pauseButton.hidden = false;
        this.pauseButton.addEventListener("click", () => {
          this.state.userPaused = !this.state.userPaused;
          this.updateAutoplay();
        }, { signal });
      }
      this.addEventListener("pointerenter", () => this.setState("hovered", true), { signal });
      this.addEventListener("pointerleave", () => this.setState("hovered", false), { signal });
      this.addEventListener("focusin", () => this.setState("focused", true), { signal });
      this.addEventListener("focusout", (event) => {
        if (!this.contains(event.relatedTarget)) this.setState("focused", false);
      }, { signal });
      document.addEventListener("visibilitychange", () => this.updateAutoplay(), { signal });
      this.updateAutoplay();
    }

    // Theme editor: show the selected slide and hold autoplay meanwhile.
    document.addEventListener("shopify:block:select", (event) => {
      const index = this.slides.indexOf(event.target);
      if (index < 0) return;
      this.state.editor = true;
      this.go(index, false, true);
      this.updateAutoplay();
    }, { signal });
    document.addEventListener("shopify:block:deselect", (event) => {
      if (!this.slides.includes(event.target)) return;
      this.state.editor = false;
      this.updateAutoplay();
    }, { signal });
  }

  /**
   * Slides after the first are lazy, so they would only start downloading as
   * they slide in. Once the page has loaded, fetch the ones shown at this
   * screen size (not the hidden desktop/mobile alternates) so they are ready.
   */
  preloadSlides(signal) {
    const load = () => {
      for (const img of this.querySelectorAll('.banner-carousel__media img[loading="lazy"]')) {
        if (getComputedStyle(img).display !== "none") img.loading = "eager";
      }
    };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true, signal });
  }

  disconnectedCallback() {
    this.controller?.abort();
    clearInterval(this.timer);
  }

  go(index, fromUser = false, instant = false) {
    const count = this.slides.length;
    const previous = this.index;
    this.index = (index + count) % count;
    if (this.index === previous && !instant) return;

    // Set the direction, and reset the incoming slide to its starting state,
    // then apply both before animating. Without the reset, going back to the
    // slide that just left (still fully shown underneath) would not animate.
    this.dataset.direction = index < previous ? "prev" : "next";
    if (instant) this.classList.add("is-instant");
    this.slides[this.index].classList.remove("is-leaving");
    this.offsetWidth;

    // Slide moves the track; the other transitions stack the slides.
    if (this.dataset.transition === "slide") {
      this.track.style.translate = `${this.index * -100}% 0`;
    }

    this.slides.forEach((slide, i) => {
      const active = i === this.index;
      slide.classList.toggle("is-active", active);
      slide.classList.toggle("is-leaving", i === previous && !active);
      slide.toggleAttribute("inert", !active);
      if (active) slide.removeAttribute("aria-hidden");
      else slide.setAttribute("aria-hidden", "true");
    });
    this.thumbs.forEach((thumb, i) => {
      if (i === this.index) thumb.setAttribute("aria-current", "true");
      else thumb.removeAttribute("aria-current");
    });
    if (this.current) this.current.textContent = String(this.index + 1).padStart(2, "0");
    this.progress?.style.setProperty("--progress", `${((this.index + 1) / count) * 100}%`);

    if (instant) {
      this.offsetWidth; // apply the jump before restoring transitions
      this.classList.remove("is-instant");
    }

    if (fromUser) this.restartTimer();
  }

  onThumbKeydown(event) {
    const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const position = this.thumbs.indexOf(event.currentTarget);
    const next = this.thumbs[(position + moves[event.key] + this.thumbs.length) % this.thumbs.length];
    next.focus();
    this.go(Number(next.dataset.thumb), true);
  }

  addSwipe(signal) {
    let startX = null;
    let startY = 0;
    this.track.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse") return;
      startX = event.clientX;
      startY = event.clientY;
    }, { signal });
    this.track.addEventListener("pointerup", (event) => {
      if (startX === null) return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      startX = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) this.go(this.index + (dx < 0 ? 1 : -1), true);
    }, { signal });
    this.track.addEventListener("pointercancel", () => {
      startX = null;
    }, { signal });
  }

  setState(key, value) {
    this.state[key] = value;
    this.updateAutoplay();
  }

  updateAutoplay() {
    const { userPaused, hovered, focused, editor } = this.state;
    const running = !userPaused && !hovered && !focused && !editor && !document.hidden;
    if (this.pauseButton) {
      this.pauseButton.classList.toggle("is-paused", userPaused);
      this.pauseButton.setAttribute(
        "aria-label",
        userPaused ? this.pauseButton.dataset.labelPlay : this.pauseButton.dataset.labelPause,
      );
    }
    clearInterval(this.timer);
    this.timer = running ? setInterval(() => this.go(this.index + 1), this.interval) : null;
  }

  restartTimer() {
    if (this.timer) this.updateAutoplay();
  }
}

if (!customElements.get("banner-carousel")) {
  customElements.define("banner-carousel", BannerCarousel);
}
