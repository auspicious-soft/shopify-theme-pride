/**
 * Collection products (sections/main-collection.liquid) and its filter drawer
 * (snippets/filter-drawer.liquid).
 *
 * Without JavaScript the filter form, sort and page links are plain GET
 * requests. With it, Apply, a sort change, "Clear all" and page links fetch
 * the section through the Section Rendering API and swap only the regions
 * marked [data-collection-region], push the URL (Back / Forward fetch again),
 * keep open filter groups open, close the drawer and ask pride-motion.js to
 * animate the new cards. Links marked [data-collection-replace] (search type
 * tabs) swap the whole section instead of the regions.
 *
 * Infinite scroll (data-mode="infinite"): when the end of the grid nears the
 * viewport, the next page's cards are appended (the URL stays the same).
 */

class MainCollection extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;

    this.addEventListener(
      "submit",
      (event) => {
        const form = event.target.closest("[data-filter-form]");
        if (!form) return;
        event.preventDefault();
        this.goTo(this.urlFromForm(form), { push: true, scroll: true });
      },
      { signal },
    );

    this.addEventListener(
      "change",
      (event) => {
        if (!event.target.matches("[data-collection-sort]")) return;
        const form = event.target.form;
        if (form) this.goTo(this.urlFromForm(form), { push: true });
      },
      { signal },
    );

    this.addEventListener(
      "click",
      (event) => {
        const link = event.target.closest("[data-pagination] a[href], a[data-filter-clear], a[data-collection-replace]");
        if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (link.hasAttribute("data-collection-replace")) {
          for (const tab of link.parentElement.querySelectorAll("[data-collection-replace]")) {
            if (tab === link) tab.setAttribute("aria-current", "page");
            else tab.removeAttribute("aria-current");
          }
          this.goTo(link.href, { push: true, replaceAll: true });
          return;
        }
        const isPage = Boolean(link.closest("[data-pagination]"));
        this.goTo(link.href, { push: true, scroll: true, focusGrid: isPage });
      },
      { signal },
    );

    window.addEventListener(
      "popstate",
      () => this.goTo(window.location.href, { push: false, replaceAll: Boolean(this.querySelector("[data-collection-replace]")) }),
      { signal },
    );

    if (this.dataset.mode === "infinite") {
      this.setAttribute("data-ready", "");
      this.observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) this.loadNext();
        },
        { rootMargin: "0px 0px 600px 0px" },
      );
      this.observeSentinel();
    }
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.request?.abort();
    this.observer?.disconnect();
  }

  /** Fetches this section at a URL and returns its <main-collection>. */
  async fetchSection(href) {
    this.request?.abort();
    this.request = new AbortController();
    const url = new URL(href, window.location.href);
    url.searchParams.set("section_id", this.dataset.sectionId);
    const response = await fetch(url, { signal: this.request.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const next = new DOMParser().parseFromString(await response.text(), "text/html").querySelector("main-collection");
    if (!next) throw new Error("Section markup not found");
    return next;
  }

  /* Infinite scroll ---------------------------------------------------- */

  observeSentinel() {
    if (!this.observer) return;
    this.observer.disconnect();
    const sentinel = this.querySelector("[data-sentinel]");
    if (sentinel && sentinel.querySelector("[data-next]")) this.observer.observe(sentinel);
  }

  async loadNext() {
    const link = this.querySelector("[data-next]");
    if (!link || this.getAttribute("aria-busy") === "true") return;

    this.setAttribute("aria-busy", "true");
    this.classList.add("is-loading-more");
    try {
      const next = await this.fetchSection(link.href);
      const grid = this.querySelector(".main-collection__grid");
      const items = next.querySelectorAll(".main-collection__grid > li");
      grid?.append(...[...items].map((item) => document.importNode(item, true)));

      const count = this.querySelector('[data-collection-region="count"]');
      const freshCount = next.querySelector('[data-collection-region="count"]');
      if (count && freshCount) count.replaceWith(document.importNode(freshCount, true));
      const sentinel = this.querySelector("[data-sentinel]");
      const freshSentinel = next.querySelector("[data-sentinel]");
      if (sentinel && freshSentinel) sentinel.replaceWith(document.importNode(freshSentinel, true));

      grid?.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }));
      const status = this.querySelector(".load-more__status");
      const announcer = this.querySelector("[data-collection-announce]");
      if (announcer && status) announcer.textContent = status.textContent.trim();
    } catch (error) {
      if (error.name === "AbortError") return;
      // Leave the plain next link visible as a fallback.
      this.removeAttribute("data-ready");
      this.observer.disconnect();
      return;
    } finally {
      this.classList.remove("is-loading-more");
      this.removeAttribute("aria-busy");
    }
    // Still in view (short pages, tall screens)? Observe again to keep loading.
    this.observeSentinel();
  }

  /** The form's URL with empty fields (blank price) left out. */
  urlFromForm(form) {
    const url = new URL(form.action, window.location.href);
    url.search = "";
    for (const [name, value] of new FormData(form)) {
      if (value !== "") url.searchParams.append(name, value);
    }
    return url.toString();
  }

  async goTo(href, { push = false, scroll = false, focusGrid = false, replaceAll = false } = {}) {
    this.setAttribute("aria-busy", "true");

    const openGroups = new Set(
      [...this.querySelectorAll("details[data-filter-param][open]")].map((group) => group.dataset.filterParam),
    );

    try {
      const next = await this.fetchSection(href);

      if (replaceAll) {
        const hadFocus = this.contains(document.activeElement) && document.activeElement.matches("[data-collection-replace]");
        this.replaceChildren(...[...next.childNodes].map((node) => document.importNode(node, true)));
        if (hadFocus) this.querySelector('[data-collection-replace][aria-current="page"]')?.focus({ preventScroll: true });
      } else {
        for (const region of this.querySelectorAll("[data-collection-region]")) {
          const fresh = next.querySelector(`[data-collection-region="${region.dataset.collectionRegion}"]`);
          if (fresh) region.replaceWith(document.importNode(fresh, true));
        }
      }

      // Keep groups the shopper opened; groups with a selected value open on their own.
      for (const group of this.querySelectorAll("details[data-filter-param]")) {
        if (openGroups.has(group.dataset.filterParam)) group.open = true;
      }

      if (push) history.pushState({}, "", new URL(href, window.location.href));
      this.observeSentinel();

      const drawer = this.querySelector("dialog.drawer[open]");
      if (drawer) window.themeDrawer?.close(drawer);

      const results = this.querySelector('[data-collection-region="results"]') || this;
      results?.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }));

      if (scroll && this.getBoundingClientRect().top < 0) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        this.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
      if (focusGrid) this.querySelector(".product-card a[href]")?.focus({ preventScroll: true });

      const announcer = this.querySelector("[data-collection-announce]");
      const count = this.querySelector('[data-collection-region="count"]');
      if (announcer && count) announcer.textContent = count.textContent.trim();
    } catch (error) {
      if (error.name === "AbortError") return;
      window.location.href = href;
    } finally {
      this.removeAttribute("aria-busy");
    }
  }
}

/** Price filter: two range thumbs kept in step with the min / max fields. */
class PriceRange extends HTMLElement {
  connectedCallback() {
    this.ranges = {
      min: this.querySelector('[data-range="min"]'),
      max: this.querySelector('[data-range="max"]'),
    };
    this.fields = {
      min: this.querySelector('[data-field="min"]'),
      max: this.querySelector('[data-field="max"]'),
    };
    if (!this.ranges.min || !this.ranges.max) return;

    this.addEventListener("input", (event) => {
      const range = event.target.dataset.range;
      const field = event.target.dataset.field;
      if (range) this.fromRange(range);
      if (field) this.fromField(field);
    });
    this.paint();
  }

  get limit() {
    return Number(this.ranges.max.max) || 0;
  }

  fromRange(side) {
    const min = Number(this.ranges.min.value);
    const max = Number(this.ranges.max.value);
    // Thumbs never cross.
    if (side === "min" && min > max) this.ranges.min.value = max;
    if (side === "max" && max < min) this.ranges.max.value = min;
    const value = Number(this.ranges[side].value);
    // The ends of the track mean "no limit": leave that field empty.
    const atEnd = side === "min" ? value <= 0 : value >= this.limit;
    if (this.fields[side]) this.fields[side].value = atEnd ? "" : value;
    this.paint();
  }

  fromField(side) {
    const raw = this.fields[side].value;
    this.ranges[side].value = raw === "" ? (side === "min" ? 0 : this.limit) : Number(raw);
    this.paint();
  }

  paint() {
    const limit = this.limit || 1;
    this.style.setProperty("--range-min", `${(Number(this.ranges.min.value) / limit) * 100}%`);
    this.style.setProperty("--range-max", `${(Number(this.ranges.max.value) / limit) * 100}%`);
  }
}

if (!customElements.get("main-collection")) customElements.define("main-collection", MainCollection);
if (!customElements.get("price-range")) customElements.define("price-range", PriceRange);
