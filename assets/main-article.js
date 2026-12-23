/**
 * Article page (sections/main-article.liquid): reading progress line, the
 * "In this story" contents built from the story's h2 / h3 headings (current
 * heading highlighted), and a share button (system share sheet, else copy link).
 */

class ArticlePage extends HTMLElement {
  connectedCallback() {
    this.content = this.querySelector("[data-article-content]");
    if (!this.content) return;
    this.controller = new AbortController();
    this.buildContents();
    this.setupProgress();
    this.setupShare();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
  }

  buildContents() {
    const wrap = this.querySelector("[data-toc-wrap]");
    const list = this.querySelector("[data-toc]");
    if (!wrap || !list) return;

    // Animated headings hold a visual copy and a .motion-sr copy; read the plain one
    const label = (h) => (h.querySelector(".motion-sr") || h).textContent.trim();
    const headings = [...this.content.querySelectorAll("h2, h3")].filter((h) => label(h));
    if (headings.length < 2) return;

    const used = new Set();
    const links = new Map();
    for (const heading of headings) {
      if (!heading.id) {
        const base = label(heading).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
        let id = base;
        for (let n = 2; used.has(id) || document.getElementById(id); n++) id = `${base}-${n}`;
        heading.id = id;
      }
      used.add(heading.id);

      const item = document.createElement("li");
      if (heading.tagName === "H3") item.className = "is-sub";
      const link = document.createElement("a");
      link.href = `#${heading.id}`;
      link.textContent = label(heading);
      item.append(link);
      list.append(item);
      links.set(heading, link);
    }
    wrap.hidden = false;

    // Highlight the heading nearest the top of the reading area.
    this.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (!visible.length) return;
        for (const link of links.values()) link.removeAttribute("aria-current");
        links.get(visible[0].target)?.setAttribute("aria-current", "true");
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    headings.forEach((h) => this.observer.observe(h));
  }

  setupProgress() {
    const bar = this.querySelector("[data-progress]");
    if (!bar) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = this.content.getBoundingClientRect();
      const total = rect.height - window.innerHeight * 0.5;
      const done = Math.min(1, Math.max(0, (window.innerHeight * 0.5 - rect.top) / Math.max(total, 1)));
      bar.style.setProperty("--article-progress", done.toFixed(4));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const { signal } = this.controller;
    window.addEventListener("scroll", schedule, { passive: true, signal });
    window.addEventListener("resize", schedule, { signal });
    update();
  }

  setupShare() {
    const button = this.querySelector("[data-share]");
    const status = this.querySelector("[data-share-status]");
    if (!button) return;
    button.addEventListener(
      "click",
      async () => {
        const data = { title: document.title, url: window.location.href };
        try {
          if (navigator.share) {
            await navigator.share(data);
            return;
          }
          await navigator.clipboard.writeText(data.url);
          if (status) {
            status.textContent = this.dataset.copied || "";
            clearTimeout(this.statusTimer);
            this.statusTimer = setTimeout(() => (status.textContent = ""), 2500);
          }
        } catch (error) {
          // Share sheet dismissed or clipboard blocked: nothing to do.
        }
      },
      { signal: this.controller.signal },
    );
  }
}

if (!customElements.get("article-page")) {
  customElements.define("article-page", ArticlePage);
}
