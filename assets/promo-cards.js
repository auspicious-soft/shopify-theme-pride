/** <promo-scroll>: pins the promo cards and turns page scroll into sideways movement. Without it, or with reduced motion, the cards stay a swipe slider. */

const MIN_MEDIA_HEIGHT = 80;

class PromoScroll extends HTMLElement {
  connectedCallback() {
    this.stage = this.querySelector("[data-stage]");
    this.track = this.querySelector("[data-track]");
    if (!this.stage || !this.track) return;

    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.controller = new AbortController();
    const { signal } = this.controller;
    window.addEventListener("scroll", () => this.schedule(), { passive: true, signal });
    window.addEventListener("resize", () => this.layout(), { passive: true, signal });
    this.reducedMotion.addEventListener("change", () => this.layout(), { signal });

    // Keyboard focus brings its card into view; a mouse click must not move the page.
    this.track.addEventListener("focusin", (event) => {
      if (event.target.matches(":focus-visible")) this.scrollToCard(event.target.closest("li"));
    }, { signal });
    // Theme editor: show the selected card.
    this.addEventListener("shopify:block:select", (event) => this.scrollToCard(event.target), { signal });

    // Clipped cards may never trigger lazy loading, so load them all near the viewport.
    this.observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      for (const image of this.track.querySelectorAll("img[loading='lazy']")) image.loading = "eager";
      this.observer.disconnect();
    }, { rootMargin: "100% 0px" });
    this.observer.observe(this);

    // The header and purchase bar publish their heights on <html>; the pinned padding uses them.
    let heights = this.barHeights;
    this.heightObserver = new MutationObserver(() => {
      if (this.barHeights === heights) return;
      heights = this.barHeights;
      this.layout();
    });
    this.heightObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });

    this.resizeObserver = new ResizeObserver(() => this.layout());
    this.resizeObserver.observe(this.stage);
    this.resizeObserver.observe(this.track);
    this.layout();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.heightObserver?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  get barHeights() {
    const { style } = document.documentElement;
    return style.getPropertyValue("--site-top-height") + style.getPropertyValue("--purchase-bar-height");
  }

  /** Pins on every screen size as long as there is something to scroll. */
  layout() {
    this.classList.add("is-pinned");
    this.distance = this.track.scrollWidth - this.track.clientWidth;
    this.pinned = !this.reducedMotion.matches && this.distance > 1;
    this.classList.toggle("is-pinned", this.pinned);
    this.fitCards();
    this.style.height = this.pinned ? `${this.stage.offsetHeight + this.distance}px` : "";
    if (this.pinned) this.track.removeAttribute("tabindex");
    else this.track.tabIndex = 0;
    this.update();
  }

  /** Phones: card images shrink to fit the screen. A section still too tall scrolls to its end, then pins. */
  fitCards() {
    this.stickyTop = 0;
    this.style.removeProperty("--promo-media-height");
    if (this.pinned) {
      const { minHeight, paddingTop, paddingBottom } = getComputedStyle(this.stage);
      const screen = parseFloat(minHeight);
      const space = screen - parseFloat(paddingTop) - parseFloat(paddingBottom);
      const text = Math.max(...[...this.track.children].map((card) => this.textHeight(card)));
      this.style.setProperty("--promo-media-height", `${Math.max(space - text, MIN_MEDIA_HEIGHT)}px`);
      this.stickyTop = Math.min(screen - this.stage.offsetHeight, 0);
    }
    this.stage.style.top = this.pinned ? `${this.stickyTop}px` : "";
  }

  /** Height the card's text needs, without the stretch of equal-height cards. */
  textHeight(card) {
    const content = card.firstElementChild;
    const { paddingTop, paddingBottom, rowGap } = getComputedStyle(content);
    const parts = [...content.children].reduce((sum, part) => sum + part.offsetHeight, 0);
    const gaps = Math.max(content.children.length - 1, 0) * (parseFloat(rowGap) || 0);
    return parts + gaps + parseFloat(paddingTop) + parseFloat(paddingBottom) + 2;
  }

  schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.update());
  }

  update() {
    if (!this.pinned) return;
    const travelled = Math.min(Math.max(this.stickyTop - this.getBoundingClientRect().top, 0), this.distance);
    this.track.scrollLeft = this.isRtl ? -travelled : travelled;
  }

  get isRtl() {
    return getComputedStyle(this.track).direction === "rtl";
  }

  scrollToCard(card) {
    if (!card || card.parentElement !== this.track) return;
    const edge = this.isRtl ? "right" : "left";
    const first = this.track.firstElementChild.getBoundingClientRect()[edge];
    const offset = Math.abs(card.getBoundingClientRect()[edge] - first);
    if (this.pinned) {
      const top = this.getBoundingClientRect().top + window.scrollY - this.stickyTop + Math.min(offset, this.distance);
      window.scrollTo({ top, behavior: "instant" });
      this.update();
    } else {
      this.track.scrollTo({ left: this.isRtl ? -offset : offset });
    }
  }
}

if (!customElements.get("promo-scroll")) customElements.define("promo-scroll", PromoScroll);
