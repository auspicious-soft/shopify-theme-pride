/**
 * Product card thumbnails (snippets/product-card.liquid).
 *
 * Progressive enhancement: without JavaScript the card shows the featured
 * image and links to the product. This element makes each thumbnail swap
 * the main image, and the arrows scroll the strip when it overflows.
 */

class ProductCard extends HTMLElement {
  connectedCallback() {
    this.list = this.querySelector("[data-thumbs]");
    if (!this.list) return;

    this.image = this.querySelector(".product-card__image");
    this.prev = this.querySelector("[data-thumbs-prev]");
    this.next = this.querySelector("[data-thumbs-next]");

    this.controller = new AbortController();
    const { signal } = this.controller;

    this.list.addEventListener(
      "click",
      (event) => {
        const thumb = event.target.closest(".product-card__thumb");
        if (thumb) this.show(thumb);
      },
      { signal },
    );
    this.prev?.addEventListener("click", () => this.scroll(-1), { signal });
    this.next?.addEventListener("click", () => this.scroll(1), { signal });
    this.list.addEventListener("scroll", () => this.updateArrows(), { signal, passive: true });

    if ("ResizeObserver" in window) {
      this.resizeObserver = new ResizeObserver(() => this.updateArrows());
      this.resizeObserver.observe(this.list);
    }
    this.updateArrows();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
  }

  show(thumb) {
    if (!this.image) return;
    this.image.srcset = thumb.dataset.srcset ?? "";
    this.image.src = thumb.dataset.src ?? this.image.src;
    this.image.alt = thumb.dataset.alt ?? "";
    for (const button of this.list.querySelectorAll(".product-card__thumb")) {
      button.setAttribute("aria-pressed", String(button === thumb));
    }
  }

  scroll(direction) {
    this.list.scrollBy({ left: direction * this.list.clientWidth * 0.75 });
  }

  updateArrows() {
    const { scrollLeft, scrollWidth, clientWidth } = this.list;
    const overflow = scrollWidth - clientWidth > 1;
    if (this.prev) this.prev.hidden = !overflow || scrollLeft <= 1;
    if (this.next) this.next.hidden = !overflow || scrollLeft + clientWidth >= scrollWidth - 1;
  }
}

if (!customElements.get("product-card")) {
  customElements.define("product-card", ProductCard);
}
