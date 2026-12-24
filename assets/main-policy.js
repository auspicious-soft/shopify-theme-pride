/**
 * Policy page (sections/main-policy.liquid).
 * Keeps the contents open on desktop and folded on phones, closes it after a
 * tap on phones, and marks the clause in view with aria-current.
 */
class PolicyPage extends HTMLElement {
  connectedCallback() {
    this.toc = this.querySelector("[data-toc]");
    if (!this.toc) return;
    this.links = [...this.toc.querySelectorAll('a[href^="#"]')];
    this.desktop = window.matchMedia("(min-width: 990px)");
    this.controller = new AbortController();
    const { signal } = this.controller;

    const syncOpen = () => (this.toc.open = this.desktop.matches);
    syncOpen();
    this.desktop.addEventListener("change", syncOpen, { signal });

    this.toc.addEventListener(
      "click",
      (event) => {
        if (event.target.closest("a") && !this.desktop.matches) this.toc.open = false;
      },
      { signal },
    );

    const clauses = this.links
      .map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))))
      .filter(Boolean);
    if (!clauses.length) return;

    this.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (!visible.length) return;
        const id = visible[0].target.id;
        for (const link of this.links) {
          if (link.hash.slice(1) === id) link.setAttribute("aria-current", "true");
          else link.removeAttribute("aria-current");
        }
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    clauses.forEach((clause) => this.observer.observe(clause));
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
  }
}

if (!customElements.get("policy-page")) {
  customElements.define("policy-page", PolicyPage);
}
