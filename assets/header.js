/**
 * Header behaviour (sections/header.liquid).
 *
 * Progressive enhancement throughout:
 * - <site-header>: the menu drawer is a shared .drawer dialog opened and
 *   closed by assets/drawer.js (Invoker Commands and a method="dialog" form
 *   keep it working without JavaScript). With a sticky setting it marks the header as stuck once the page
 *   scrolls (swapping the sticky color scheme and logo), and with "On scroll
 *   up" it scrolls away with the page and slides in only on scroll up.
 * - Desktop menus: each top-level link with sub-links is a <details> (works
 *   without JavaScript on click). The script opens them on hover when the
 *   "Open menus on" setting is Hover, keeps one open at a time, closes on
 *   Escape, an outside click or when focus leaves, and flips a dropdown that
 *   would run off the right edge.
 * - <localization-form>: the country and language popup, a shared .drawer;
 *   see the class below.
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

    // Shopify's account popup closes 180ms after its close event; the class plays the drawer's exit.
    for (const account of this.querySelectorAll("shopify-account")) {
      this.styleAccount(account);
      account.addEventListener("open", () => account.classList.remove("is-closing"), { signal });
      account.addEventListener("close", () => {
        account.classList.add("is-closing");
        setTimeout(() => account.classList.remove("is-closing"), 200);
      }, { signal });
    }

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

  /** Loads the drawer heading and close button styles into the account popup's shadow root. */
  async styleAccount(account) {
    await customElements.whenDefined("shopify-account");
    if (!account.shadowRoot || !account.dataset.styles || account.shadowRoot.querySelector("[data-theme-styles]")) return;
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: account.dataset.styles });
    link.dataset.themeStyles = "";
    account.shadowRoot.append(link);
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

      if (hover) {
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
    this.wrapper?.classList.remove("is-shown");
  }

  /**
   * Sticky header (Always or On scroll up). Sets .is-stuck on the header once
   * the page scrolls past its starting position, swapping in the sticky color
   * scheme (and, through CSS, the sticky logo). With On scroll up the header
   * leaves with the page and .is-shown pins it only while scrolling up.
   */
  setupSticky(signal) {
    this.wrapper = this.closest(".header-wrapper") || this;
    this.header = this.querySelector(".site-header");
    const scrollUp = this.dataset.sticky === "scroll-up";
    const { scheme, stickyScheme } = this.header?.dataset ?? {};
    let lastY = window.scrollY;
    let ticking = false;
    let shown = false;

    // Where the header starts: the bottom of whatever sits above it (the
    // announcement bar). A sticky element's own offsetTop moves while stuck.
    const startY = () => {
      const previous = this.wrapper.previousElementSibling;
      return previous ? previous.offsetTop + previous.offsetHeight : 0;
    };

    const update = () => {
      ticking = false;
      // Clamped: the bounce at the page ends is not a scroll up.
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(maxY, 0));
      const pastStart = y > startY();
      let stuck = pastStart;

      if (scrollUp) {
        this.wrapper.style.setProperty("--header-height", `${this.wrapper.offsetHeight + 1}px`);
        const keepVisible =
          this.drawer?.open ||
          Boolean(this.querySelector(":focus-visible, details[data-header-menu][open]"));
        if (!pastStart) shown = false;
        else if (keepVisible) shown = true;
        else if (Math.abs(y - lastY) > 3) shown = y < lastY;
        this.wrapper.classList.toggle("is-shown", shown);
        // Keeps the sticky colors while it slides out; the first scroll down keeps the normal ones.
        stuck = pastStart && (shown || this.header?.classList.contains("is-stuck"));
      }
      if (Math.abs(y - lastY) > 3 || !pastStart) lastY = y;

      if (this.header && stuck !== this.header.classList.contains("is-stuck")) {
        this.header.classList.toggle("is-stuck", stuck);
        if (scheme && stickyScheme && scheme !== stickyScheme) {
          this.header.classList.remove(stuck ? scheme : stickyScheme);
          this.header.classList.add(stuck ? stickyScheme : scheme);
        }
      }
    };

    const schedule = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };
    window.addEventListener("scroll", schedule, { passive: true, signal });
    window.addEventListener("resize", schedule, { passive: true, signal });

    // Show the header when keyboard focus moves into it.
    this.addEventListener("focusin", schedule, { signal });

    update();
  }
}

/**
 * Country and language popup (snippets/localization-drawer.liquid). A click on
 * a country or language applies it at once: the form posts in the background
 * while a bar fills the popup's top edge, then the page moves to the new
 * locale. Adds the country search and A–Z rail (hidden without JavaScript,
 * where a fallback button submits).
 */
class LocalizationForm extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController();
    const { signal } = this.controller;
    this.form = this.querySelector("form");
    this.drawer = this.closest("dialog");
    this.list = this.querySelector("[data-country-list]");
    if (!this.form) return;

    this.form.addEventListener("change", (event) => {
      if (event.target.type !== "radio") return;
      this.updateTicket();
      this.apply();
    }, { signal });

    this.drawer?.addEventListener("drawer:open", () => this.revealCurrent(), { signal });

    this.setupSearch(signal);
  }

  disconnectedCallback() {
    this.controller?.abort();
  }

  /** Posts the form, fills the progress bar to the end, then loads the returned page. */
  async apply() {
    if (this.busy) return;
    this.busy = true;
    this.setAttribute("aria-busy", "true");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // One continuous fill: 90% over 4s (held there while waiting), the last 10% after.
    const total = 5000;
    const fill = still
      ? null
      : this.drawer?.animate?.(
          [
            { scale: "0 1", easing: "cubic-bezier(0.1, 0.6, 0.3, 1)" },
            { scale: "0.9 1", offset: 0.8, easing: "linear" },
            { scale: "1 1" },
          ],
          { duration: total, fill: "forwards", pseudoElement: "::after" },
        );
    const hold = setTimeout(() => fill?.pause(), total * 0.8);

    let url;
    try {
      const response = await fetch(this.form.action, { method: "POST", body: new FormData(this.form) });
      if (!response.ok) throw new Error(String(response.status));
      url = response.url;
    } catch {
      clearTimeout(hold);
      this.form.submit(); // normal page post as a fallback
      return;
    }

    // Saved: speed the same animation up so it glides to the end in about 600ms.
    clearTimeout(hold);
    if (fill) {
      const remaining = total - (fill.currentTime ?? 0);
      fill.updatePlaybackRate(Math.max(1, remaining / 600));
      fill.play();
      await fill.finished.catch(() => {});
    }
    window.location.assign(url);
  }

  selection() {
    const value = (name) => this.form.querySelector(`input[name="${name}"]:checked`);
    return { country: value("country_code"), language: value("language_code") };
  }

  /** Writes the chosen country/language into the ticket and stamps the flag while the page reloads. */
  updateTicket() {
    const { country, language } = this.selection();

    const place = this.querySelector("[data-ticket-place]");
    const currency = this.querySelector("[data-ticket-currency]");
    const lang = this.querySelector("[data-ticket-language]");
    const flag = this.querySelector("[data-ticket-flag] img");
    if (place) place.textContent = country?.dataset.label ?? language?.dataset.name ?? place.textContent;
    if (currency && country) currency.textContent = country.dataset.currency;
    if (lang && language) lang.textContent = language.dataset.label;
    const currencyName = this.querySelector("[data-ticket-currency-name]");
    const languageName = this.querySelector("[data-ticket-language-name]");
    if (currencyName && country) currencyName.textContent = country.dataset.currency;
    if (languageName && language) languageName.textContent = language.dataset.name;

    if (flag && country && flag.dataset.src !== country.dataset.flag) {
      flag.dataset.src = country.dataset.flag;
      flag.removeAttribute("srcset");
      flag.src = country.dataset.flag;
    }
    const stamp = this.querySelector("[data-ticket]");
    stamp?.classList.remove("is-stamped");
    void stamp?.offsetWidth; // restart the stamp animation
    stamp?.classList.add("is-stamped");
  }

  /** On open: clear the search and scroll the chosen country into the list's view. */
  revealCurrent() {
    const filter = this.querySelector("[data-country-filter]");
    if (filter?.value) {
      filter.value = "";
      this.filter("");
    }
    const checked = this.list?.querySelector("input:checked")?.closest("label");
    if (checked) this.list.scrollTop = checked.offsetTop - this.list.clientHeight / 2 + checked.offsetHeight / 2;
  }

  setupSearch(signal) {
    const search = this.querySelector("[data-country-search]");
    const rail = this.querySelector("[data-letter-rail]");
    const filter = this.querySelector("[data-country-filter]");
    if (!this.list) return;
    if (search) search.hidden = false;
    if (rail) rail.hidden = false;

    filter?.addEventListener("input", () => this.filter(filter.value), { signal });
    // Enter in the search box must not submit the form.
    filter?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") event.preventDefault();
    }, { signal });

    rail?.addEventListener("click", (event) => {
      const letter = event.target.closest("[data-jump]")?.dataset.jump;
      const heading = letter && this.list.querySelector(`.header-localization__letter[data-letter="${CSS.escape(letter)}"]`);
      if (!heading) return;
      this.list.scrollTo({ top: heading.offsetTop, behavior: "smooth" });
      heading.nextElementSibling?.querySelector("input")?.focus({ preventScroll: true });
    }, { signal });
  }

  /** Shows only countries matching the query (name, code or currency); hides empty letters. */
  filter(query) {
    const term = query.trim().toLowerCase();
    const visible = new Set();
    for (const label of this.list.querySelectorAll("[data-country-name]")) {
      const match = !term || label.dataset.countryName.includes(term);
      label.hidden = !match;
      if (match) visible.add(label.dataset.letter);
    }
    for (const heading of this.list.querySelectorAll(".header-localization__letter")) {
      heading.hidden = !visible.has(heading.dataset.letter);
    }
    this.querySelector("[data-country-empty]")?.toggleAttribute("hidden", visible.size > 0);
    this.querySelector("[data-letter-rail]")?.classList.toggle("is-dimmed", Boolean(term));
    this.list.scrollTop = 0;
  }
}

if (!customElements.get("site-header")) {
  customElements.define("site-header", SiteHeader);
}
if (!customElements.get("localization-form")) {
  customElements.define("localization-form", LocalizationForm);
}
