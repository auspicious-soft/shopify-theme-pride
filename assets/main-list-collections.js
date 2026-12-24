/**
 * Collection list pagination (sections/main-list-collections.liquid; also main-blog,
 * which sets data-focus to its card links).
 *
 * Both modes fetch pages through the Section Rendering API and keep working
 * as plain links without JavaScript.
 *
 * - numbers: clicking a page link swaps the results region in place, pushes
 *   the page URL to the history (Back / Forward fetch again), scrolls to the
 *   top of the list, moves focus to the first card and announces the page.
 * - filters: links inside [data-filter] (main-blog tags) swap the results the
 *   same way, without scrolling, and keep focus on the chosen tag.
 * - infinite: when the end of the list comes near the viewport, the next
 *   page's cards are appended to their columns (the server numbers them from
 *   the page offset, so the tall/short pattern continues).
 */

class CollectionList extends HTMLElement {
  connectedCallback() {
    this.results = this.querySelector("[data-results]");
    if (!this.results) return;

    this.announcer = this.querySelector("[data-announce]");
    this.controller = new AbortController();
    const { signal } = this.controller;

    this.addEventListener(
      "click",
      (event) => {
        const link = event.target.closest("[data-filter] a[href]");
        if (!link || !this.contains(link)) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (link.getAttribute("aria-current") === "page") return;
        this.goTo(link.href, { push: true, filter: true });
      },
      { signal },
    );
    window.addEventListener("popstate", () => this.goTo(window.location.href, { push: false }), { signal });

    if (this.dataset.mode === "infinite") {
      this.setAttribute("data-ready", "");
      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) this.loadNext();
        },
        { rootMargin: "0px 0px 600px 0px" },
      );
      this.observeSentinel();
    } else {
      this.addEventListener(
        "click",
        (event) => {
          const link = event.target.closest("[data-pagination] a[href]");
          if (!link || !this.contains(link)) return;
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          this.goTo(link.href, { push: true });
        },
        { signal },
      );
    }
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.request?.abort();
    this.observer?.disconnect();
  }

  /** Fetches a page of this section and returns its <collection-list>. */
  async fetchSection(href) {
    this.request?.abort();
    this.request = new AbortController();
    const url = new URL(href, window.location.href);
    url.searchParams.set("section_id", this.dataset.sectionId);
    const response = await fetch(url, { signal: this.request.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    const section = new DOMParser().parseFromString(html, "text/html").querySelector("collection-list");
    if (!section) throw new Error("Section markup not found");
    return section;
  }

  /** Asks pride-motion.js to animate cards just added (it skips ones already animated). */
  animateNew() {
    this.results.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }));
  }

  /* Page numbers ------------------------------------------------------- */

  async goTo(href, { push, filter = false }) {
    this.setAttribute("aria-busy", "true");
    try {
      const next = await this.fetchSection(href);
      const results = next.querySelector("[data-results]");
      if (!results) throw new Error("Results not found");

      this.results.replaceChildren(...[...results.childNodes].map((node) => document.importNode(node, true)));
      this.animateNew();
      if (this.observer) this.observeSentinel();

      if (push) {
        const url = new URL(href, window.location.href);
        url.searchParams.delete("section_id");
        history.pushState({}, "", url);
      }

      if (filter) {
        const current = this.querySelector('[data-filter] [aria-current="page"]');
        current?.focus({ preventScroll: true });
        if (this.announcer && current) this.announcer.textContent = current.textContent.trim();
        return;
      }

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      this.querySelector(this.dataset.focus || ".collection-list__card[href]")?.focus({ preventScroll: true });

      const current = this.querySelector("[data-current-label]");
      if (this.announcer && current) this.announcer.textContent = current.dataset.currentLabel;
    } catch (error) {
      if (error.name === "AbortError") return;
      window.location.href = href;
    } finally {
      this.removeAttribute("aria-busy");
    }
  }

  /* Infinite scroll ---------------------------------------------------- */

  observeSentinel() {
    this.observer.disconnect();
    const sentinel = this.querySelector("[data-sentinel]");
    if (sentinel && this.querySelector("[data-next]")) this.observer.observe(sentinel);
  }

  async loadNext() {
    const link = this.querySelector("[data-next]");
    if (!link || this.getAttribute("aria-busy") === "true") return;

    this.setAttribute("aria-busy", "true");
    try {
      const next = await this.fetchSection(link.href);

      for (const column of next.querySelectorAll("[data-column]")) {
        const target = this.querySelector(`[data-column="${column.dataset.column}"]`);
        if (!target) continue;
        target.append(...[...column.children].map((item) => document.importNode(item, true)));
      }
      this.animateNew();

      const status = this.querySelector("[data-status]");
      const nextStatus = next.querySelector("[data-status]");
      if (status && nextStatus) {
        status.textContent = nextStatus.textContent;
        if (this.announcer) this.announcer.textContent = nextStatus.textContent.trim();
      }

      const nextLink = next.querySelector("[data-next]");
      if (nextLink) {
        link.href = nextLink.getAttribute("href");
      } else {
        link.remove();
        this.querySelector(".load-more__spinner")?.remove();
      }
    } catch (error) {
      if (error.name === "AbortError") return;
      // Leave the plain link visible as a fallback.
      this.removeAttribute("data-ready");
      this.observer.disconnect();
      return;
    } finally {
      this.removeAttribute("aria-busy");
    }

    // Still in view (short pages, tall screens)? The observer only fires on
    // changes, so re-observe to load again if needed.
    this.observeSentinel();
  }
}

if (!customElements.get("collection-list")) {
  customElements.define("collection-list", CollectionList);
}
