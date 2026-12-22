/**
 * Cart drawer (snippets/cart-drawer.liquid) and cart page (sections/main-cart.liquid, <cart-page>):
 * quantities, removal, note, shipping estimate, discounts, recommendations. Content lives in
 * [data-cart-content]; data-section names the section that re-renders it (default cart-drawer).
 */

const SECTION = "cart-drawer";
const parse = (html) => new DOMParser().parseFromString(html, "text/html");

class CartDrawer extends HTMLElement {
  connectedCallback() {
    this.dialog = this.closest("dialog");
    this.section = this.dataset.section || SECTION;
    this.controller = new AbortController();
    const { signal } = this.controller;
    this.timers = new Map();

    this.addEventListener("click", (event) => this.onClick(event), { signal });
    this.addEventListener("change", (event) => this.onChange(event), { signal });
    this.addEventListener("submit", (event) => this.onSubmit(event), { signal });
    document.addEventListener("cart:updated", (event) => this.onCartUpdated(event), { signal });
    this.dialog?.addEventListener("drawer:open", () => this.loadRecommendations(), { signal });
    this.dialog?.addEventListener("drawer:close", () => this.closeSheet(false), { signal });
    // Cart page: extras are <details>; the shipping form fills its country when first opened.
    this.addEventListener("toggle", (event) => { if (event.target.open) this.prepareShipping(event.target); }, { capture: true, signal });
    if (!this.dialog) this.loadRecommendations();

    // Escape closes an open sheet before the drawer. Runs ahead of drawer.js (document capture).
    window.addEventListener(
      "cancel",
      (event) => {
        if (event.target !== this.dialog || !this.openSheet) return;
        event.preventDefault();
        event.stopPropagation();
        this.closeSheet();
      },
      { capture: true, signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
  }

  get content() {
    return this.querySelector("[data-cart-content]");
  }

  get openSheet() {
    return this.querySelector("[data-sheet]:not([hidden])");
  }

  /* ---------- Events ---------- */

  onClick(event) {
    const step = event.target.closest("[data-step]");
    if (step) {
      const input = step.closest(".cart-item")?.querySelector(".cart-item__input");
      if (!input) return;
      const increment = Number(input.step) || 1;
      const max = input.max ? Number(input.max) : Infinity;
      const next = (Number(input.value) || 0) + increment * Number(step.dataset.step);
      input.value = Math.min(max, Math.max(0, next));
      this.queueLine(input);
      return;
    }

    const remove = event.target.closest("[data-cart-remove]");
    if (remove) {
      event.preventDefault();
      this.changeLine(Number(remove.dataset.cartRemove), 0);
      return;
    }

    const opener = event.target.closest("[data-sheet-open]");
    if (opener) {
      this.showSheet(opener.dataset.sheetOpen);
      return;
    }

    const sheet = event.target.closest("[data-sheet]");
    if (event.target.closest("[data-sheet-close]") || (sheet && event.target === sheet)) {
      this.closeSheet();
      return;
    }

    const code = event.target.closest("[data-discount-remove]");
    if (code) {
      const codes = this.codes.filter((value) => value !== code.dataset.discountRemove);
      this.update({ discount: codes.join(",") }).catch((error) => this.announce(error.message || this.dataset.error));
    }
  }

  onChange(event) {
    if (event.target.matches(".cart-item__input")) this.queueLine(event.target, 0);
    if (event.target.matches("[data-shipping-country]")) this.fillProvinces(event.target);
  }

  onSubmit(event) {
    const form = event.target;
    if (form.matches("[data-cart-note]")) {
      event.preventDefault();
      this.saveNote(form);
    } else if (form.matches("[data-cart-discount]")) {
      event.preventDefault();
      this.applyDiscount(form);
    } else if (form.matches("[data-cart-shipping]")) {
      event.preventDefault();
      this.estimateShipping(form);
    }
  }

  /** Cart changes made elsewhere (quick add, quick view). */
  async onCartUpdated(event) {
    if (event.detail?.source === this.section) return;
    const html = event.detail?.sections?.[this.section];
    if (html) this.render(html);
    else await this.refresh();

    if (this.hasAttribute("data-open-on-add") && this.dialog && !this.dialog.open) {
      document.querySelectorAll("dialog[open]").forEach((dialog) => {
        if (dialog === this.dialog) return;
        if (dialog.matches(".drawer")) window.themeDrawer?.close(dialog);
        else dialog.close();
      });
      window.themeDrawer?.open(this.dialog);
    }
  }

  /* ---------- Cart requests ---------- */

  async request(url, body) {
    this.content?.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...body, sections: [this.section, "header"], sections_url: window.location.pathname }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.status) throw new Error(data.description || data.message || "");
      this.render(data.sections?.[this.section]);
      document.dispatchEvent(new CustomEvent("cart:updated", { detail: { ...data, source: this.section } }));
      return data;
    } finally {
      this.content?.removeAttribute("aria-busy");
    }
  }

  update(body) {
    return this.request(this.dataset.updateUrl, body);
  }

  async refresh() {
    const url = `${this.dataset.cartUrl}?section_id=${encodeURIComponent(this.section)}`;
    const response = await fetch(url).catch(() => null);
    if (response?.ok) this.render(await response.text());
  }

  /** Debounces quantity typing and stepping per line. */
  queueLine(input, delay = 350) {
    const line = Number(input.closest(".cart-item")?.dataset.line);
    clearTimeout(this.timers.get(line));
    this.timers.set(
      line,
      setTimeout(() => {
        this.timers.delete(line);
        if (Number(input.value) !== Number(input.dataset.quantity)) this.changeLine(line, Number(input.value) || 0);
      }, delay),
    );
  }

  async changeLine(line, quantity) {
    try {
      await this.request(this.dataset.changeUrl, { line, quantity });
      this.announce(this.dataset.updated);
    } catch (error) {
      const item = this.querySelector(`.cart-item[data-line="${line}"]`);
      const input = item?.querySelector(".cart-item__input");
      if (input) input.value = input.dataset.quantity;
      const message = item?.querySelector("[data-line-error]");
      if (message) {
        message.textContent = error.message || this.dataset.error;
        message.hidden = false;
      } else {
        this.announce(error.message || this.dataset.error);
      }
    }
  }

  get codes() {
    return (this.content?.dataset.codes || "").split(",").filter(Boolean);
  }

  async saveNote(form) {
    try {
      await this.update({ note: form.elements.note.value });
      this.closeSheet();
      this.announce(this.dataset.noteSaved);
    } catch (error) {
      this.announce(error.message || this.dataset.error);
    }
  }

  async applyDiscount(form) {
    const code = form.elements.discount.value.trim();
    if (!code) return;
    const showError = (text) => {
      const error = this.querySelector("[data-discount-error]");
      if (!error) return;
      error.textContent = text || error.dataset.message;
      error.hidden = false;
    };
    try {
      const codes = this.codes.filter((value) => value.toLowerCase() !== code.toLowerCase());
      const data = await this.update({ discount: [...codes, code].join(",") });
      const applied = data.discount_codes?.find((entry) => entry.code.toLowerCase() === code.toLowerCase());
      if (!applied?.applicable) {
        // Drop a code that doesn't apply, then say why.
        await this.update({ discount: codes.join(",") });
        showError();
      }
    } catch (error) {
      showError(error.message);
    }
  }

  async estimateShipping(form) {
    const results = form.querySelector("[data-shipping-results]");
    const params = new URLSearchParams();
    params.set("shipping_address[country]", form.elements.country.value);
    params.set("shipping_address[province]", form.elements.province?.value || "");
    params.set("shipping_address[zip]", form.elements.zip.value.trim());
    results.replaceChildren();
    form.setAttribute("aria-busy", "true");

    try {
      const response = await fetch(`${this.dataset.cartUrl}/shipping_rates.json?${params}`, {
        headers: { Accept: "application/json" },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errors = Object.entries(data).map(([field, messages]) => `${field} ${[].concat(messages).join(", ")}`);
        throw new Error(errors.join(". "));
      }
      const rates = data.shipping_rates || [];
      if (!rates.length) {
        results.textContent = results.dataset.none;
        return;
      }
      const intro = document.createElement("p");
      intro.textContent = results.dataset.rates;
      const list = document.createElement("ul");
      list.className = "cart-sheet__rates";
      list.setAttribute("role", "list");
      const locale = document.documentElement.lang || undefined;
      for (const rate of rates) {
        const item = document.createElement("li");
        const name = document.createElement("span");
        const price = document.createElement("strong");
        name.textContent = rate.presentment_name || rate.name;
        price.textContent = new Intl.NumberFormat(locale, { style: "currency", currency: rate.currency }).format(rate.price);
        item.append(name, price);
        list.append(item);
      }
      results.append(intro, list);
    } catch (error) {
      results.textContent = error.message || this.dataset.error;
    } finally {
      form.removeAttribute("aria-busy");
    }
  }

  fillProvinces(select) {
    const form = select.form;
    const wrap = form.querySelector("[data-shipping-province-wrap]");
    const provinceSelect = form.querySelector("[data-shipping-province]");
    let provinces = [];
    try {
      provinces = JSON.parse(select.selectedOptions[0]?.dataset.provinces || "[]");
    } catch {
      provinces = [];
    }
    provinceSelect.replaceChildren(...provinces.map(([value, label]) => new Option(label, value)));
    wrap.hidden = provinces.length === 0;
  }

  /* ---------- Rendering ---------- */

  render(html) {
    const fresh = html && parse(html).querySelector("[data-cart-content]");
    const current = this.content;
    if (!fresh || !current) return;

    // Keep loaded recommendations while the cart's products are unchanged.
    const oldRecos = current.querySelector("cart-recommendations");
    const newRecos = fresh.querySelector("cart-recommendations");
    if (oldRecos && newRecos && oldRecos.dataset.loaded) {
      if (oldRecos.dataset.key === newRecos.dataset.key && oldRecos.dataset.url === newRecos.dataset.url) {
        newRecos.replaceWith(oldRecos);
      } else {
        newRecos.innerHTML = oldRecos.innerHTML;
      }
    }

    // Keep elements that scripts set up once, such as the dynamic checkout buttons.
    for (const kept of current.querySelectorAll("[data-cart-keep]")) {
      fresh.querySelector(`[data-cart-keep="${kept.dataset.cartKeep}"]`)?.replaceWith(kept);
    }

    const sheet = this.openSheet?.dataset.sheet;
    const openDetails = [...current.querySelectorAll("details[open][id]")].map((details) => details.id);
    const hadFocus = current.contains(document.activeElement);
    const focusedId = hadFocus ? document.activeElement.id : "";
    current.replaceWith(fresh);

    for (const id of openDetails) {
      const details = document.getElementById(id);
      if (details) details.open = true;
    }
    if (sheet) this.showSheet(sheet, false, false);
    if (hadFocus) ((focusedId && document.getElementById(focusedId)) || this.querySelector(".drawer__close, [data-cart-focus]"))?.focus({ preventScroll: true });

    if (!this.dialog || this.dialog.open) this.loadRecommendations();
  }

  async loadRecommendations() {
    const element = this.querySelector("cart-recommendations");
    if (!element || element.dataset.loaded || element.dataset.loading) return;
    element.dataset.loading = "true";
    try {
      const response = await fetch(element.dataset.url);
      const inner = response.ok && parse(await response.text()).querySelector("[data-recommendations]");
      if (inner && element.isConnected) {
        element.innerHTML = inner.innerHTML;
        element.dataset.loaded = "true";
      }
    } catch {
      // No recommendations: the drawer works without them.
    } finally {
      delete element.dataset.loading;
    }
  }

  /** animate: false restores a sheet after a refresh without replaying its slide. */
  showSheet(name, focus = true, animate = true) {
    const sheet = this.querySelector(`[data-sheet="${name}"]`);
    if (!sheet) return;
    if (this.openSheet && this.openSheet !== sheet) this.closeSheet(false);
    sheet.classList.toggle("is-instant", !animate);
    sheet.hidden = false;
    this.querySelector(`[data-sheet-open="${name}"]`)?.setAttribute("aria-expanded", "true");
    this.prepareShipping(sheet);
    // preventScroll: focusing mid-slide would scroll the whole drawer and make it jump.
    if (focus) sheet.querySelector("textarea, input, select")?.focus({ preventScroll: true });
  }

  /** Selects the visitor's country in a shipping form the first time it shows. */
  prepareShipping(container) {
    const country = container.querySelector("[data-shipping-country]");
    if (!country || country.dataset.ready) return;
    country.dataset.ready = "true";
    const match = [...country.options].find((option) => option.value === country.dataset.default);
    if (match) country.value = match.value;
    // Setting .value fires no event: refresh the custom dropdown button.
    country.closest("custom-select")?.sync?.();
    this.fillProvinces(country);
  }

  closeSheet(returnFocus = true) {
    const sheet = this.openSheet;
    if (!sheet) return;
    sheet.hidden = true;
    const opener = this.querySelector(`[data-sheet-open="${sheet.dataset.sheet}"]`);
    opener?.setAttribute("aria-expanded", "false");
    if (returnFocus) opener?.focus({ preventScroll: true });
  }

  announce(message) {
    const status = this.querySelector("[data-cart-status]");
    if (!status || !message) return;
    status.textContent = "";
    requestAnimationFrame(() => {
      status.textContent = message;
    });
  }
}

if (!customElements.get("cart-drawer")) customElements.define("cart-drawer", CartDrawer);

/** Cart page: the same behavior without a dialog (sections/main-cart.liquid). */
class CartPage extends CartDrawer {}
if (!customElements.get("cart-page")) customElements.define("cart-page", CartPage);
