/**
 * Header behaviour (sections/header.liquid).
 *
 * Progressive enhancement throughout:
 * - <site-header>: the menu drawer is a modal <dialog>. Its menu button opens
 *   it with the Invoker Commands API and its close button submits a
 *   method="dialog" form, so it works without JavaScript. This adds the slide
 *   out animation, closing on a backdrop click, aria-expanded on the menu
 *   button, and a click handler for browsers without Invoker Commands.
 *   With the "On scroll up" sticky setting it hides the header wrapper while
 *   the visitor scrolls down and shows it again when they scroll up.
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

    if (this.dataset.sticky === "scroll-up") this.setupScrollUp(signal);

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

  disconnectedCallback() {
    this.controller?.abort();
    clearTimeout(this.closeTimer);
    this.wrapper?.classList.remove("is-hidden");
  }

  /** Hide the sticky header while scrolling down; show it when scrolling up. */
  setupScrollUp(signal) {
    this.wrapper = this.closest(".header-wrapper") || this;
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = Math.max(window.scrollY, 0);
      // Hide only once the page has scrolled well past the header.
      const pastHeader = y > this.wrapper.offsetHeight * 2;
      const keepVisible =
        this.drawer?.open || this.contains(document.activeElement);
      const hide = pastHeader && y > lastY && !keepVisible;
      this.wrapper.classList.toggle("is-hidden", hide);
      lastY = y;
    };

    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(update);
      },
      { passive: true, signal },
    );
    // Show the header when keyboard focus moves into it.
    this.addEventListener(
      "focusin",
      () => this.wrapper.classList.remove("is-hidden"),
      { signal },
    );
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
