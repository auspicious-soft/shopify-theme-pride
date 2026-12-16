const NO_HOVER = window.matchMedia("(hover: none)");

/** True for taps (touch or pen); keyboard and mouse clicks keep following links. */
function isTouch(event) {
  if (event.pointerType) return event.pointerType !== "mouse";
  return event.detail > 0 && NO_HOVER.matches;
}

class HeroBanner extends HTMLElement {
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

    const first = this.querySelector(".hero-banner__thumb.is-active");
    if (first) this.select(first.dataset.lookIndex);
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

if (!customElements.get("hero-banner")) {
  customElements.define("hero-banner", HeroBanner);
}
