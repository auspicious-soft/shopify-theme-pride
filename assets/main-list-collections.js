/**
 * Collection list "Load more" (sections/main-list-collections.liquid).
 *
 * The button is a link to the next page, so it works without JavaScript.
 * With JavaScript it fetches that page through the Section Rendering API,
 * appends each column's new cards to the matching column (the server already
 * numbered them from the page offset, so the tall/short pattern continues),
 * then updates the status text and the button, and moves focus to the first
 * new card.
 */

class CollectionList extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    this.addEventListener(
      "click",
      (event) => {
        const link = event.target.closest("[data-load-more]");
        if (!link || !this.contains(link)) return;
        event.preventDefault();
        this.loadMore(link);
      },
      { signal: this.controller.signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.request?.abort();
  }

  async loadMore(link) {
    if (this.getAttribute("aria-busy") === "true") return;

    const url = new URL(link.href, window.location.href);
    url.searchParams.set("section_id", this.dataset.sectionId);

    this.request = new AbortController();
    this.setAttribute("aria-busy", "true");
    link.setAttribute("aria-disabled", "true");

    try {
      const response = await fetch(url, { signal: this.request.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const html = await response.text();
      const next = new DOMParser().parseFromString(html, "text/html").querySelector("collection-list");
      if (!next) throw new Error("Section markup not found");

      let firstNew = null;
      for (const column of next.querySelectorAll("[data-column]")) {
        const target = this.querySelector(`[data-column="${column.dataset.column}"]`);
        if (!target) continue;
        for (const item of [...column.children]) {
          const adopted = document.importNode(item, true);
          target.append(adopted);
          const order = Number(adopted.style.getPropertyValue("--item-order"));
          if (!firstNew || order < Number(firstNew.style.getPropertyValue("--item-order"))) firstNew = adopted;
        }
      }

      const status = this.querySelector("[data-status]");
      const nextStatus = next.querySelector("[data-status]");
      if (status && nextStatus) status.textContent = nextStatus.textContent;

      const nextLink = next.querySelector("[data-load-more]");
      if (nextLink) {
        link.href = nextLink.getAttribute("href");
        link.removeAttribute("aria-disabled");
      } else {
        link.remove();
      }

      firstNew?.querySelector("a")?.focus({ preventScroll: true });
    } catch (error) {
      if (error.name === "AbortError") return;
      // Fall back to a normal page load.
      window.location.href = link.href;
    } finally {
      this.removeAttribute("aria-busy");
    }
  }
}

if (!customElements.get("collection-list")) {
  customElements.define("collection-list", CollectionList);
}
