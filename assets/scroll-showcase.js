/**
 * Scroll showcase (sections/scroll-showcase.liquid).
 *
 * Pins the split card while its runway scrolls past and maps the scroll
 * position to a slide: each slide owns an equal share of the runway. CSS
 * moves the text and image columns from the --ss-index custom property.
 * Inactive panels are inert, so their links and text stay out of the tab
 * order and the accessibility tree. In the theme editor, selecting a slide
 * block scrolls to that slide.
 */

class ScrollShowcase extends HTMLElement {
  connectedCallback() {
    this.runway = this.querySelector("[data-runway]");
    this.stage = this.querySelector("[data-stage]");
    this.panels = [...this.querySelectorAll("[data-panel]")];
    this.media = [...this.querySelectorAll("[data-media]")];
    if (!this.runway || !this.stage || this.panels.length === 0) return;

    this.index = -1;
    this.setAttribute("data-ready", "");

    this.controller = new AbortController();
    const { signal } = this.controller;
    window.addEventListener("scroll", () => this.schedule(), { passive: true, signal });
    window.addEventListener("resize", () => this.schedule(), { passive: true, signal });

    // Theme editor: show the selected slide.
    document.addEventListener(
      "shopify:block:select",
      (event) => {
        const index = this.panels.indexOf(event.target);
        if (index !== -1) this.scrollToSlide(index);
      },
      { signal },
    );

    // Slides wait off-screen inside a clipped column, where lazy images may
    // never load: load them all once the section comes near the viewport.
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        for (const image of this.querySelectorAll("img[loading='lazy']")) image.loading = "eager";
        this.observer.disconnect();
      },
      { rootMargin: "100% 0px" },
    );
    this.observer.observe(this);

    this.update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update());
  }

  /** Scroll travelled while pinned, from 0 to 1. */
  progress() {
    const top = parseFloat(getComputedStyle(this.stage).top) || 0;
    const travel = this.runway.offsetHeight - this.stage.offsetHeight;
    if (travel <= 0) return 0;
    const distance = top - this.runway.getBoundingClientRect().top;
    return Math.min(Math.max(distance / travel, 0), 1);
  }

  update() {
    const count = this.panels.length;
    const index = Math.min(count - 1, Math.floor(this.progress() * count));
    if (index === this.index) return;
    this.index = index;
    this.style.setProperty("--ss-index", String(index));
    this.panels.forEach((panel, i) => this.setActive(panel, i === index));
    this.media.forEach((item, i) => this.setActive(item, i === index));
  }

  setActive(element, active) {
    element.inert = !active;
    if (active) {
      element.removeAttribute("aria-hidden");
    } else {
      element.setAttribute("aria-hidden", "true");
    }
  }

  scrollToSlide(index) {
    const count = this.panels.length;
    const top = parseFloat(getComputedStyle(this.stage).top) || 0;
    const travel = this.runway.offsetHeight - this.stage.offsetHeight;
    const runwayTop = this.runway.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: runwayTop - top + (travel * (index + 0.5)) / count, behavior: "instant" });
    this.update();
  }
}

if (!customElements.get("scroll-showcase")) {
  customElements.define("scroll-showcase", ScrollShowcase);
}
