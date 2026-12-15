class HeroBanner extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;

    const activate = (event) => {
      const target = event.target.closest?.("[data-look-index]");
      if (target && this.contains(target)) this.select(target.dataset.lookIndex);
    };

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
