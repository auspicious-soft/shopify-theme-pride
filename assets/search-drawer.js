/** Search drawer: live results (Predictive Search API), tabs, popular terms. */

const SECTION_ID = "predictive-search";

class SearchDrawer extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;
    this.input = this.querySelector("[data-search-input]");
    this.results = this.querySelector("[data-search-results]");
    this.suggestions = this.querySelector("[data-search-suggestions]");
    this.footer = this.querySelector("[data-search-footer]");
    this.clearButton = this.querySelector("[data-search-clear]");
    this.submitButton = this.querySelector("[data-search-submit]");
    this.status = this.querySelector("[data-search-status]");
    if (!this.input || !this.results) return;

    this.input.addEventListener("input", () => this.schedule(), { signal });
    this.clearButton?.addEventListener(
      "click",
      () => {
        this.input.value = "";
        this.reset();
        this.input.focus();
      },
      { signal },
    );
    this.addEventListener("click", (event) => this.onClick(event), { signal });
    this.addEventListener("keydown", (event) => this.onKeydown(event), { signal });
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.request?.abort();
    clearTimeout(this.timer);
  }

  get query() {
    return this.input.value.trim();
  }

  schedule() {
    clearTimeout(this.timer);
    const hasQuery = this.query.length > 0;
    if (this.clearButton) this.clearButton.hidden = !hasQuery;
    if (this.submitButton) this.submitButton.hidden = hasQuery;
    if (!hasQuery) {
      this.reset();
      return;
    }
    this.timer = setTimeout(() => this.search(), 250);
  }

  async search() {
    const query = this.query;
    if (!query) return;

    this.request?.abort();
    const request = new AbortController();
    this.request = request;

    const url = new URL(this.dataset.url, window.location.origin);
    url.searchParams.set("q", query);
    url.searchParams.set("resources[type]", this.dataset.types || "product");
    url.searchParams.set("resources[limit]", this.dataset.limit || "6");
    url.searchParams.set("resources[limit_scope]", "each");
    url.searchParams.set("resources[options][prefix]", "last");
    url.searchParams.set("resources[options][fields]", "title,product_type,variants.title,vendor,tag,body,author");
    url.searchParams.set("section_id", SECTION_ID);

    this.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error(response.statusText);
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const fresh = doc.getElementById("PredictiveSearchResults");
      if (!fresh || this.query !== query) return;

      this.results.innerHTML = fresh.innerHTML;
      this.results.hidden = false;
      if (this.suggestions) this.suggestions.hidden = true;
      if (this.footer) this.footer.hidden = false;
      this.announce(this.results.querySelector("[data-search-status-text]")?.textContent);
    } catch (error) {
      if (error.name !== "AbortError") this.announce("");
    } finally {
      if (this.request === request) this.removeAttribute("aria-busy");
    }
  }

  reset() {
    this.request?.abort();
    this.removeAttribute("aria-busy");
    this.results.hidden = true;
    this.results.replaceChildren();
    if (this.suggestions) this.suggestions.hidden = false;
    if (this.footer) this.footer.hidden = true;
    if (this.clearButton) this.clearButton.hidden = true;
    if (this.submitButton) this.submitButton.hidden = false;
    this.announce("");
  }

  announce(message) {
    if (!this.status) return;
    this.status.textContent = "";
    if (message) requestAnimationFrame(() => (this.status.textContent = message.trim()));
  }

  onClick(event) {
    const term = event.target.closest("[data-search-term]");
    if (term) {
      event.preventDefault();
      this.input.value = term.dataset.searchTerm;
      this.schedule();
      this.input.focus();
      return;
    }
    const tab = event.target.closest("[data-search-tab]");
    if (tab) this.selectTab(tab);
  }

  onKeydown(event) {
    const tab = event.target.closest("[data-search-tab]");
    if (!tab) return;
    const tabs = [...this.querySelectorAll("[data-search-tab]")];
    const index = tabs.indexOf(tab);
    const next = {
      ArrowRight: tabs[(index + 1) % tabs.length],
      ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
      Home: tabs[0],
      End: tabs[tabs.length - 1],
    }[event.key];
    if (!next) return;
    event.preventDefault();
    this.selectTab(next, true);
  }

  selectTab(tab, focus = false) {
    for (const item of this.querySelectorAll("[data-search-tab]")) {
      const selected = item === tab;
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(item.getAttribute("aria-controls"));
      if (panel) panel.hidden = !selected;
    }
    if (focus) tab.focus();
  }
}

if (!customElements.get("search-drawer")) {
  customElements.define("search-drawer", SearchDrawer);
}
