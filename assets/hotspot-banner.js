const NO_HOVER = window.matchMedia("(hover: none)");
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

/** True for taps (touch or pen); keyboard and mouse clicks keep following links. */
function isTouch(event) {
  if (event.pointerType) return event.pointerType !== "mouse";
  return event.detail > 0 && NO_HOVER.matches;
}

class HotspotBanner extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;

    const activate = (event) => {
      const target = event.target.closest?.("[data-look-index]");
      if (target && this.contains(target)) this.select(target.dataset.lookIndex);
    };

    // Touch screens have no hover: a tap on a thumbnail or hotspot switches
    // the look instead of opening the product; the card's button opens it.
    this.addEventListener(
      "click",
      (event) => {
        const target = event.target.closest?.("[data-look-index]");
        if (!target || !this.contains(target) || !isTouch(event)) return;
        event.preventDefault();
        this.select(target.dataset.lookIndex);
      },
      { signal },
    );

    this.addEventListener("pointerover", activate, { signal });
    this.addEventListener("focusin", activate, { signal });
    this.addEventListener("shopify:block:select", activate, { signal });

    const first = this.querySelector(".hotspot-banner__thumb.is-active");
    if (first) this.select(first.dataset.lookIndex);

    if (/hotspot-banner--logo-/.test(this.className) && !REDUCED_MOTION.matches) this.trackLogo(signal);
  }

  /** Logo scroll effect: --logo-progress goes 0 → 1 as the banner scrolls away; CSS picks the effect. */
  trackLogo(signal) {
    const stage = this.querySelector(".hotspot-banner__stage");
    if (!stage) return;
    let queued = false;
    const update = () => {
      queued = false;
      const rect = stage.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      const progress = Math.min(1, Math.max(0, -rect.top / (rect.height * 0.8)));
      this.style.setProperty("--logo-progress", progress.toFixed(3));
    };
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", schedule, { passive: true, signal });
    window.addEventListener("resize", schedule, { passive: true, signal });
    update();
  }

  disconnectedCallback() {
    this.controller?.abort();
  }

  select(index) {
    if (!index || index === this.active) return;
    this.active = index;

    for (const item of this.querySelectorAll("[data-look-index]")) {
      item.classList.toggle("is-active", item.dataset.lookIndex === index);
    }
    for (const card of this.querySelectorAll("[data-look-card]")) {
      card.hidden = card.dataset.lookCard !== index;
    }
  }
}

if (!customElements.get("hotspot-banner")) {
  customElements.define("hotspot-banner", HotspotBanner);
}
