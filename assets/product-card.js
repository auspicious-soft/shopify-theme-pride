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
    this.reveal(thumb);
  }

  /** Scrolls the strip, not the page, so a partly hidden thumbnail is fully in view. */
  reveal(thumb) {
    const list = this.list.getBoundingClientRect();
    const item = thumb.getBoundingClientRect();
    if (item.left < list.left) this.list.scrollBy({ left: item.left - list.left });
    else if (item.right > list.right) this.list.scrollBy({ left: item.right - list.right });
  }

  /** Moves the strip by the thumbnails that fit, so none is left half cut. */
  scroll(direction) {
    const item = this.list.querySelector("li");
    const gap = parseFloat(getComputedStyle(this.list).columnGap) || 0;
    const step = item ? item.offsetWidth + gap : this.list.clientWidth;
    const perView = Math.max(1, Math.floor((this.list.clientWidth + gap) / step));
    this.list.scrollBy({ left: direction * perView * step });
  }

  /** Arrows show only when the strip overflows, and dim at either end. */
  updateArrows() {
    const { scrollWidth, clientWidth } = this.list;
    const scrollLeft = Math.abs(this.list.scrollLeft);
    const overflow = scrollWidth - clientWidth > 1;
    const atStart = scrollLeft <= 1;
    const atEnd = scrollLeft + clientWidth >= scrollWidth - 1;
    if (this.prev) {
      this.prev.hidden = !overflow;
      this.prev.disabled = atStart;
    }
    if (this.next) {
      this.next.hidden = !overflow;
      this.next.disabled = atEnd;
    }
  }
}

if (!customElements.get("product-card")) {
  customElements.define("product-card", ProductCard);
}
