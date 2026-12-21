/**
 * <custom-select>: the theme's dropdown (styles: .select in base.css).
 *
 * Wraps a native <select>, which stays in the form for submission and is the
 * no-JavaScript fallback. Once upgraded it draws a button and a list box in
 * the theme's design (select-only combobox pattern): arrow keys, Home / End,
 * Page Up / Down, Enter / Space, Escape, Tab and type-to-search. Choosing an
 * option sets the native select and fires its input and change events, so
 * forms and other scripts keep working unchanged.
 *
 * Markup (Liquid):
 *   <custom-select class="select">
 *     <span class="select__prefix">Sort by:</span>        optional, shown before the value
 *     <span class="select__display">…</span>               optional custom button content
 *     <select …>…</select>
 *     <span class="select__arrow">{{ chevron svg }}</span>
 *   </custom-select>
 * data-align="end" lines the list up with the button's end edge.
 *
 * The list opens in the top layer (popover) where supported, so drawers and
 * scroll areas never clip it. Options changed by script rebuild the list;
 * after setting .value by script, call element.sync().
 */

const supportsPopover = typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
let uid = 0;

class CustomSelect extends HTMLElement {
  connectedCallback() {
    if (this.button) return;
    this.select = this.querySelector(":scope > select");
    if (!this.select) return;

    const id = `CustomSelect-${++uid}`;
    this.controller = new AbortController();
    const { signal } = this.controller;

    // Button: the visible control.
    this.button = document.createElement("button");
    this.button.type = "button";
    this.button.className = "select__button";
    this.button.setAttribute("role", "combobox");
    this.button.setAttribute("aria-haspopup", "listbox");
    this.button.setAttribute("aria-expanded", "false");
    this.button.setAttribute("aria-controls", `${id}-list`);
    if (this.select.disabled) this.button.disabled = true;

    const label = this.select.id ? document.querySelector(`label[for="${CSS.escape(this.select.id)}"]`) : null;
    if (label) {
      label.id ||= `${id}-label`;
      this.button.setAttribute("aria-labelledby", `${label.id} ${id}-value`);
      label.addEventListener("click", (event) => {
        event.preventDefault();
        this.button.focus();
      }, { signal });
    } else if (this.select.getAttribute("aria-label")) {
      this.button.setAttribute("aria-label", this.select.getAttribute("aria-label"));
    }

    const prefix = this.querySelector(":scope > .select__prefix");
    this.display = this.querySelector(":scope > .select__display");
    const arrow = this.querySelector(":scope > .select__arrow");
    this.value = document.createElement("span");
    this.value.className = this.display ? "visually-hidden" : "select__value";
    this.value.id = `${id}-value`;
    this.button.append(...[prefix, this.display, this.value, arrow].filter(Boolean));

    // List box.
    this.list = document.createElement("ul");
    this.list.className = "select__list";
    this.list.id = `${id}-list`;
    this.list.setAttribute("role", "listbox");
    this.list.tabIndex = -1;
    if (label) this.list.setAttribute("aria-labelledby", label.id);
    if (supportsPopover) this.list.popover = "manual";
    else this.list.hidden = true;

    // The native select stays for the form, hidden from sight and focus.
    this.select.classList.add("select__native");
    this.select.tabIndex = -1;
    this.select.setAttribute("aria-hidden", "true");
    this.select.addEventListener("focus", () => this.button.focus({ preventScroll: true }), { signal });
    this.select.addEventListener("change", () => this.sync(), { signal });

    this.append(this.button, this.list);
    this.classList.add("is-ready");
    this.build();

    this.button.addEventListener("click", () => (this.isOpen ? this.close() : this.open()), { signal });
    this.button.addEventListener("keydown", (event) => this.onKeydown(event), { signal });
    this.list.addEventListener("click", (event) => {
      const option = event.target.closest('[role="option"]');
      if (option && option.getAttribute("aria-disabled") !== "true") this.choose(Number(option.dataset.index));
    }, { signal });
    this.list.addEventListener("pointermove", (event) => {
      const option = event.target.closest('[role="option"]');
      if (option) this.highlight(Number(option.dataset.index), false);
    }, { signal });
    document.addEventListener("pointerdown", (event) => {
      if (this.isOpen && !this.contains(event.target)) this.close(false);
    }, { signal });

    // Options replaced or edited by script (for example cart provinces).
    this.observer = new MutationObserver(() => this.build());
    this.observer.observe(this.select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "label"] });
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.observer?.disconnect();
    this.stopTracking();
  }

  get isOpen() {
    return this.button?.getAttribute("aria-expanded") === "true";
  }

  /** Rebuilds the options from the native select. */
  build() {
    const options = [...this.select.options];
    this.list.replaceChildren(
      ...options.map((option, index) => {
        const item = document.createElement("li");
        item.className = "select__option";
        item.id = `${this.list.id}-${index}`;
        item.dataset.index = index;
        item.setAttribute("role", "option");
        item.textContent = option.textContent.trim();
        if (option.lang) item.lang = option.lang;
        if (option.disabled) item.setAttribute("aria-disabled", "true");
        item.hidden = option.hidden;
        return item;
      }),
    );
    this.button.disabled = this.select.disabled || options.length === 0;
    this.sync();
  }

  /** Shows the native select's current value on the button and in the list. */
  sync() {
    if (!this.list) return;
    const index = this.select.selectedIndex;
    const option = this.select.options[index];
    this.value.textContent = option ? option.textContent.trim() : "";
    for (const item of this.list.children) {
      item.setAttribute("aria-selected", String(Number(item.dataset.index) === index));
    }
  }

  open() {
    if (this.isOpen || this.button.disabled) return;
    this.sync();
    this.button.setAttribute("aria-expanded", "true");
    if (supportsPopover) this.list.showPopover();
    else this.list.hidden = false;
    this.position();
    this.highlight(Math.max(this.select.selectedIndex, 0));
    this.track();
  }

  close(focus = true) {
    if (!this.isOpen) return;
    this.button.setAttribute("aria-expanded", "false");
    this.button.removeAttribute("aria-activedescendant");
    if (supportsPopover) this.list.hidePopover();
    else this.list.hidden = true;
    this.stopTracking();
    if (focus) this.button.focus({ preventScroll: true });
  }

  choose(index) {
    const changed = index !== this.select.selectedIndex;
    this.select.selectedIndex = index;
    this.sync();
    this.close();
    if (changed) {
      this.select.dispatchEvent(new Event("input", { bubbles: true }));
      this.select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  highlight(index, scroll = true) {
    const items = [...this.list.children];
    if (!items.length) return;
    const clamped = Math.min(Math.max(index, 0), items.length - 1);
    items.forEach((item, i) => item.classList.toggle("is-active", i === clamped));
    this.active = clamped;
    this.button.setAttribute("aria-activedescendant", items[clamped].id);
    if (scroll) items[clamped].scrollIntoView({ block: "nearest" });
  }

  /** Next enabled option from `from`, stepping by `step`. */
  step(from, step) {
    const items = [...this.list.children];
    let index = from;
    for (let i = 0; i < items.length; i++) {
      index = Math.min(Math.max(index + step, 0), items.length - 1);
      if (items[index].getAttribute("aria-disabled") !== "true") return index;
      if (index === 0 || index === items.length - 1) break;
    }
    return from;
  }

  onKeydown(event) {
    const { key } = event;
    const count = this.list.children.length;

    if (!this.isOpen) {
      if (["ArrowDown", "ArrowUp", "Enter", " ", "Home", "End"].includes(key)) {
        event.preventDefault();
        this.open();
        if (key === "Home") this.highlight(this.step(-1, 1));
        if (key === "End") this.highlight(this.step(count, -1));
      } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const match = this.find(key);
        if (match !== -1) this.choose(match);
      }
      return;
    }

    switch (key) {
      case "ArrowDown":
        event.preventDefault();
        this.highlight(this.step(this.active, 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (event.altKey) this.choose(this.active);
        else this.highlight(this.step(this.active, -1));
        break;
      case "PageDown":
        event.preventDefault();
        this.highlight(Math.min(this.active + 10, count - 1));
        break;
      case "PageUp":
        event.preventDefault();
        this.highlight(Math.max(this.active - 10, 0));
        break;
      case "Home":
        event.preventDefault();
        this.highlight(this.step(-1, 1));
        break;
      case "End":
        event.preventDefault();
        this.highlight(this.step(count, -1));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (this.list.children[this.active]?.getAttribute("aria-disabled") !== "true") this.choose(this.active);
        break;
      case "Escape":
        // preventDefault also keeps a surrounding dialog (drawer) open.
        event.preventDefault();
        event.stopPropagation();
        this.close();
        break;
      case "Tab":
        this.close(false);
        break;
      default:
        if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const match = this.find(key);
          if (match !== -1) this.highlight(match);
        }
    }
  }

  /** Type-to-search: keys typed within half a second build one search string. */
  find(key) {
    clearTimeout(this.typeTimer);
    this.typed = (this.typed || "") + key.toLowerCase();
    this.typeTimer = setTimeout(() => (this.typed = ""), 500);
    const items = [...this.list.children];
    const start = this.typed.length === 1 ? (this.isOpen ? this.active : this.select.selectedIndex) + 1 : this.isOpen ? this.active : this.select.selectedIndex;
    for (let i = 0; i < items.length; i++) {
      const index = (start + i) % items.length;
      const item = items[index];
      if (item.getAttribute("aria-disabled") !== "true" && item.textContent.toLowerCase().startsWith(this.typed)) return index;
    }
    return -1;
  }

  /** Places the list under the button (above when there is no room), inside the viewport. */
  position() {
    if (!supportsPopover) return;
    const gap = 6;
    const margin = 8;
    const rect = this.button.getBoundingClientRect();
    const list = this.list;
    list.style.minWidth = `${rect.width}px`;
    const height = list.offsetHeight;
    const width = list.offsetWidth;
    const below = window.innerHeight - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const top = height > below && above > below ? Math.max(margin, rect.top - gap - height) : rect.bottom + gap;
    const alignEnd = this.dataset.align === "end" || rect.left + width > window.innerWidth - margin;
    let left = alignEnd ? rect.right - width : rect.left;
    left = Math.min(Math.max(left, margin), window.innerWidth - width - margin);
    list.style.top = `${top}px`;
    list.style.left = `${left}px`;
    list.style.maxHeight = `${Math.max(160, Math.min(320, Math.max(below, above)))}px`;
  }

  /** While open, follow the button on scroll and resize. */
  track() {
    this.stopTracking();
    this.tracking = new AbortController();
    const reposition = () => this.position();
    window.addEventListener("scroll", reposition, { passive: true, capture: true, signal: this.tracking.signal });
    window.addEventListener("resize", reposition, { passive: true, signal: this.tracking.signal });
  }

  stopTracking() {
    this.tracking?.abort();
    this.tracking = null;
  }
}

if (!customElements.get("custom-select")) customElements.define("custom-select", CustomSelect);
