/**
 * <related-products data-url>: loads its recommendations shortly before it scrolls into view.
 * <recently-viewed>: the same, with the products this browser opened before (newest first).
 */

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
      const fresh = doc.querySelector(this.localName);
      if (!fresh?.firstElementChild) return;
      this.dataset.loaded = "true";
      this.arrange?.(fresh);
      this.replaceChildren(...fresh.children);
      this.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }));
    } catch {
      // No products: the section stays empty.
    }
  }
}

if (!customElements.get("related-products")) customElements.define("related-products", RelatedProducts);

const HISTORY_KEY = "pride:recently-viewed";
const HISTORY_SIZE = 12; // the current product plus the section's maximum of 10, with a spare

class RecentlyViewed extends RelatedProducts {
  connectedCallback() {
    const { productId, searchUrl, sectionId, limit } = this.dataset;
    if (!this.ids) {
      const history = this.readHistory().filter((id) => id !== productId);
      this.ids = history.slice(0, Number(limit));
      this.saveHistory([productId, ...history].filter(Boolean).slice(0, HISTORY_SIZE));
    }
    if (!this.ids.length) return;
    const params = new URLSearchParams({
      q: this.ids.map((id) => `id:${id}`).join(" OR "),
      type: "product",
      section_id: sectionId,
    });
    this.dataset.url = `${searchUrl}?${params}`;
    super.connectedCallback();
  }

  /** Search sorts by relevance: put the newest visit first. */
  arrange(fresh) {
    const track = fresh.querySelector("[data-track]");
    for (const id of this.ids) {
      const card = track?.querySelector(`[data-product-id="${id}"]`);
      if (card?.parentElement === track) track.append(card);
    }
  }

  readHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
      return Array.isArray(saved) ? saved.filter((id) => /^\d+$/.test(id)) : [];
    } catch {
      return [];
    }
  }

  saveHistory(ids) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(ids));
    } catch {
      // Storage is blocked: nothing is remembered.
    }
  }
}

if (!customElements.get("recently-viewed")) customElements.define("recently-viewed", RecentlyViewed);
