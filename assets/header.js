/**
 * Header behaviour (sections/header.liquid).
 *
 * Progressive enhancement throughout:
 * - <site-header>: the menu drawer is a modal <dialog>. Its menu button opens
 *   it with the Invoker Commands API and its close button submits a
 *   method="dialog" form, so it works without JavaScript. This adds the slide
 *   out animation, closing on a backdrop click, aria-expanded on the menu
 *   button, and a click handler for browsers without Invoker Commands.
 *   With a sticky setting it marks the header as stuck once the page
 *   scrolls (swapping the sticky color scheme and logo), and with "On scroll
 *   up" it hides the header while scrolling down and shows it on scroll up.
 * - <localization-form>: submits the country selector as soon as a country
 *   is picked. Without JavaScript a submit button shows.
 *
 * As custom elements they set themselves up again whenever the theme editor
 * re-renders the section.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const supportsInvokers = "commandForElement" in HTMLButtonElement.prototype;

class SiteHeader extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;

    if (this.dataset.sticky === "always" || this.dataset.sticky === "scroll-up") {
      this.setupSticky(signal);
    }
    if (this.dataset.transparent) this.trackHeight();

    this.drawer = this.querySelector("dialog.menu-drawer");
    this.toggle = this.querySelector("[data-drawer-open]");
    if (!this.drawer || !this.toggle) return;

    if (!supportsInvokers) {
      this.toggle.addEventListener("click", () => this.open(), { signal });
    }

    // Animate the close button and the Escape key instead of closing at once.
    this.querySelector("[data-drawer-close]")?.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        this.close();
      },
      { signal },
    );
    this.drawer.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        this.close();
      },
      { signal },
    );

    // A click on the backdrop lands on the dialog element itself.
    this.drawer.addEventListener(
      "click",
      (event) => {
        if (event.target === this.drawer) this.close();
      },
      { signal },
    );

    this.drawer.addEventListener("toggle", () => this.sync(), { signal });
    this.drawer.addEventListener("close", () => this.sync(), { signal });

    // Close when the viewport grows past the breakpoint with an inline menu.
    const wide = window.matchMedia("(min-width: 990px)");
    wide.addEventListener(
      "change",
      () => {
        if (wide.matches && this.querySelector(".site-header__nav")) {
          this.drawer.close();
        }
      },
      { signal },
    );
  }

  // Publishes the announcement bar + header height so a section under the
  // transparent header can keep its content clear of them.
  trackHeight() {
    const top = this.closest(".site-top");
    if (!top || !("ResizeObserver" in window)) return;
    const update = () => {
      const height = [...top.children].reduce((sum, el) => sum + el.offsetHeight, 0);
      document.documentElement.style.setProperty("--site-top-height", `${height}px`);
    };
    this.resizeObserver = new ResizeObserver(update);
    for (const el of top.children) this.resizeObserver.observe(el);
    update();
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    clearTimeout(this.closeTimer);
    this.wrapper?.classList.remove("is-hidden");
  }

  /**
   * Sticky header (Always or On scroll up). Sets .is-stuck on the header once
   * the page scrolls past its starting position, swapping in the sticky color
   * scheme (and, through CSS, the sticky logo). With On scroll up it also hides
   * the header wrapper while scrolling down and shows it when scrolling up.
   */
  setupSticky(signal) {
    this.wrapper = this.closest(".header-wrapper") || this;
    this.header = this.querySelector(".site-header");
    const scrollUp = this.dataset.sticky === "scroll-up";
    const { scheme, stickyScheme } = this.header?.dataset ?? {};
    let lastY = window.scrollY;
    let ticking = false;

    // Where the header starts: the bottom of whatever sits above it (the
    // announcement bar). A sticky element's own offsetTop moves while stuck.
    const startY = () => {
      const previous = this.wrapper.previousElementSibling;
      return previous ? previous.offsetTop + previous.offsetHeight : 0;
    };

    const update = () => {
      ticking = false;
      const y = Math.max(window.scrollY, 0);

      const stuck = y > startY();
      if (this.header && stuck !== this.header.classList.contains("is-stuck")) {
        this.header.classList.toggle("is-stuck", stuck);
        if (scheme && stickyScheme && scheme !== stickyScheme) {
          this.header.classList.remove(stuck ? scheme : stickyScheme);
          this.header.classList.add(stuck ? stickyScheme : scheme);
        }
      }

      if (scrollUp) {
        // Hide only once the page has scrolled well past the header.
        const pastHeader = y > startY() + this.wrapper.offsetHeight * 2;
        const keepVisible =
          this.drawer?.open || this.contains(document.activeElement);
        this.wrapper.classList.toggle(
          "is-hidden",
          pastHeader && y > lastY && !keepVisible,
        );
      }
      lastY = y;
    };

    const schedule = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", schedule, { passive: true, signal });
    window.addEventListener("resize", schedule, { passive: true, signal });

    // Show the header when keyboard focus moves into it.
    this.addEventListener(
      "focusin",
      () => this.wrapper.classList.remove("is-hidden"),
      { signal },
    );

    update();
  }

  open() {
    if (this.drawer.open) return;
    this.drawer.classList.remove("is-closing");
    this.drawer.showModal();
    this.sync();
  }

  close() {
    if (!this.drawer.open || this.drawer.classList.contains("is-closing")) return;

    const animated =
      this.drawer.classList.contains("menu-drawer--animated") &&
      !reducedMotion.matches;
    if (!animated) {
      this.drawer.close();
      return;
    }

    const finish = (event) => {
      if (event && event.target !== this.drawer) return;
      clearTimeout(this.closeTimer);
      this.drawer.removeEventListener("animationend", finish);
      this.drawer.classList.remove("is-closing");
      this.drawer.close();
    };
    this.drawer.classList.add("is-closing");
    this.drawer.addEventListener("animationend", finish);
    // Fallback if the animation never runs.
    this.closeTimer = setTimeout(finish, 600);
  }

  sync() {
    this.toggle.setAttribute("aria-expanded", String(this.drawer.open));
  }
}

class LocalizationForm extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    this.addEventListener(
      "change",
      (event) => {
        const select = event.target.closest("[data-localization-select]");
        if (!select?.form) return;
        this.setAttribute("aria-busy", "true");
        select.form.requestSubmit();
      },
      { signal: this.controller.signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
  }
}

if (!customElements.get("site-header")) {
  customElements.define("site-header", SiteHeader);
}
if (!customElements.get("localization-form")) {
  customElements.define("localization-form", LocalizationForm);
}
