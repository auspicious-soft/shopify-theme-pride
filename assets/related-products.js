/** <related-products data-url>: loads its recommendations shortly before it scrolls into view. */

class RelatedProducts extends HTMLElement {
  connectedCallback() {
    if (this.dataset.loaded || !this.dataset.url) return;
    this.controller = new AbortController();
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.observer.disconnect();
        this.load();
      },
      { rootMargin: "0px 0px 800px 0px" },
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    this.controller?.abort();
  }

  async load() {
    try {
      const response = await fetch(this.dataset.url, { signal: this.controller.signal });
      if (!response.ok) return;
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const fresh = doc.querySelector("related-products");
      if (!fresh?.firstElementChild) return;
      this.dataset.loaded = "true";
      this.replaceChildren(...fresh.children);
      this.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }));
    } catch {
      // No recommendations: the section stays empty.
    }
  }
}

if (!customElements.get("related-products")) customElements.define("related-products", RelatedProducts);
