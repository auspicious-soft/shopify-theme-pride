/**
 * Header behaviour (sections/header.liquid).
 *
 * Progressive enhancement throughout:
 * - <site-header>: the menu drawer is a shared .drawer dialog opened and
 *   closed by assets/drawer.js (Invoker Commands and a method="dialog" form
 *   keep it working without JavaScript). With a sticky setting it marks the header as stuck once the page
 *   scrolls (swapping the sticky color scheme and logo), and with "On scroll
 *   up" it hides the header while scrolling down and shows it on scroll up.
 * - Desktop menus: each top-level link with sub-links is a <details> (works
 *   without JavaScript on click). The script opens them on hover when the
 *   "Open menus on" setting is Hover, keeps one open at a time, closes on
 *   Escape, an outside click or when focus leaves, and flips a dropdown that
 *   would run off the right edge.
 * - <localization-form>: a <details> dropdown (same open/close handling as
 *   the menus) whose options are submit buttons; marks itself busy on submit.
 *
 * As custom elements they set themselves up again whenever the theme editor
 * re-renders the section.
 */

class SiteHeader extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;

    if (this.dataset.sticky === "always" || this.dataset.sticky === "scroll-up") {
      this.setupSticky(signal);
    }
    if (this.dataset.transparent) this.trackHeight();
    this.setupMenus(signal);

    this.drawer = this.querySelector("dialog.menu-drawer");
    if (!this.drawer) return;

    // Close when the viewport grows past the breakpoint with an inline menu.
    const wide = window.matchMedia("(min-width: 990px)");
    wide.addEventListener(
      "change",
      () => {
        if (wide.matches && this.querySelector(".site-header__nav")) {
          window.themeDrawer?.close(this.drawer);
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

  /* Desktop menus ------------------------------------------------------ */

  setupMenus(signal) {
    const nav = this.querySelector(".site-header__nav");
    this.menus = [...this.querySelectorAll("details[data-header-menu]")];
    if (this.menus.length === 0) return;
    const hover = nav?.dataset.menuTrigger === "hover";
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)");

    for (const menu of this.menus) {
      menu.addEventListener(
        "toggle",
        () => {
          if (!menu.open) return;
          for (const other of this.menus) if (other !== menu) other.open = false;
          this.placeDropdown(menu);
          this.fitMegaMenu(menu);
        },
        { signal },
      );

      const item = menu.closest("li");
      const summary = menu.querySelector("summary");

      // Hover opens only the main menus; the localization dropdown opens on click.
      if (hover && nav.contains(menu)) {
        item.addEventListener(
          "pointerenter",
          (event) => {
            if (event.pointerType !== "mouse" || !canHover.matches) return;
            clearTimeout(menu.closeTimer);
            menu.openTimer = setTimeout(() => (menu.open = true), 60);
          },
          { signal },
        );
        item.addEventListener(
          "pointerleave",
          (event) => {
            if (event.pointerType !== "mouse") return;
            clearTimeout(menu.openTimer);
            menu.closeTimer = setTimeout(() => (menu.open = false), 200);
          },
          { signal },
        );
        // With hover, a mouse click on the title goes to its page; the keyboard still toggles.
        summary.addEventListener(
          "click",
          (event) => {
            if (event.detail === 0 || !canHover.matches || !summary.dataset.href) return;
            event.preventDefault();
            window.location.href = summary.dataset.href;
          },
          { signal },
        );
      }

      menu.addEventListener(
        "focusout",
        (event) => {
          if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
        },
        { signal },
      );
    }

    // Keep the open mega menu fitted when the window resizes or the page (and a non-sticky header) moves.
    const refit = () => this.fitMegaMenu(this.menus.find((menu) => menu.open));
    window.addEventListener("resize", refit, { passive: true, signal });
    window.addEventListener("scroll", refit, { passive: true, signal });

    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        const open = this.menus.find((menu) => menu.open);
        if (!open) return;
        event.preventDefault(); // keeps the menu drawer open when its localization dropdown closes
        open.open = false;
        open.querySelector("summary")?.focus();
      },
      { signal },
    );
    document.addEventListener(
      "click",
      (event) => {
        for (const menu of this.menus) if (menu.open && !menu.contains(event.target)) menu.open = false;
      },
      { signal },
    );

    // Theme editor: selecting a Mega menu block opens its menu.
    const editorMenu = (event) =>
      [...this.querySelectorAll("[data-shopify-editor-block]")]
        .find((el) => el.dataset.shopifyEditorBlock.includes(event.detail?.blockId))
        ?.closest("details[data-header-menu]");
    document.addEventListener("shopify:block:select", (event) => {
      const menu = editorMenu(event);
      if (menu) menu.open = true;
    }, { signal });
    document.addEventListener("shopify:block:deselect", (event) => {
      const menu = editorMenu(event);
      if (menu) menu.open = false;
    }, { signal });
  }

  /** Caps the mega menu at the space left below the header, so its bottom never runs off the screen. */
  fitMegaMenu(menu) {
    const mega = menu?.querySelector(".mega-menu");
    if (!mega) return;
    // Measured from the header's bottom edge (the panel itself is still sliding in).
    const top = Math.max(this.getBoundingClientRect().bottom, 0);
    mega.style.setProperty("--mega-max", `${Math.max(window.innerHeight - top, 240)}px`);
  }

  /** Flips a dropdown (and its fly-outs) to open leftwards when it would leave the viewport. */
  placeDropdown(menu) {
    const dropdown = menu.querySelector(".header-dropdown");
    if (!dropdown) return;
    dropdown.classList.remove("is-flipped");
    const nested = dropdown.querySelector(".header-dropdown__list--nested");
    const extra = nested ? nested.offsetWidth + 8 : 0;
    const rect = dropdown.getBoundingClientRect();
    if (rect.right + extra > document.documentElement.clientWidth - 8) dropdown.classList.add("is-flipped");
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.resizeObserver?.disconnect();
    for (const menu of this.menus ?? []) {
      clearTimeout(menu.openTimer);
      clearTimeout(menu.closeTimer);
    }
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
          this.drawer?.open ||
          this.contains(document.activeElement) ||
          Boolean(this.querySelector("details[data-header-menu][open]"));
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
}

class LocalizationForm extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    this.addEventListener("submit", () => this.setAttribute("aria-busy", "true"), {
      signal: this.controller.signal,
    });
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
