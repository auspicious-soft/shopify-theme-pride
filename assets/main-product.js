/** <main-product>: variant changes (Section Rendering API), add to cart, gallery sync and size guide preview. */

class MainProduct extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector(".purchase-bar__form");
    this.bar = this.querySelector("[data-purchase-bar]");
    this.idInput = this.querySelector("[data-variant-id]");
    this.price = this.querySelector("[data-price]");
    this.button = this.querySelector("[data-add-button]");
    this.error = this.querySelector("[data-error]");
    this.track = this.querySelector("[data-track]");
    if (!this.form || !this.bar) return;

    this.controller = new AbortController();
    const { signal } = this.controller;
    this.form.addEventListener("change", (event) => {
      if (event.target.closest("[data-option]")) this.onOptionChange(event.target);
    }, { signal });
    this.form.addEventListener("submit", (event) => this.onSubmit(event), { signal });

    this.addEventListener("click", (event) => {
      const thumb = event.target.closest("[data-media-thumb]");
      if (thumb) this.showMedia(thumb.dataset.mediaThumb);
      const step = event.target.closest("[data-step]");
      if (step) this.stepQuantity(Number(step.dataset.step));
    }, { signal });
    this.thumbs = [...this.querySelectorAll("[data-media-thumb]")];
    if (this.thumbs.length) {
      this.track.addEventListener("scroll", () => this.markThumb(), { passive: true, signal });
    }

    // Theme editor: selecting the size guide block previews its drawer.
    this.addEventListener("shopify:block:select", (event) => {
      if (event.target.matches("[data-size-guide]")) window.themeDrawer?.open(event.target);
    }, { signal });
    this.addEventListener("shopify:block:deselect", (event) => {
      if (event.target.matches("[data-size-guide]")) window.themeDrawer?.close(event.target);
    }, { signal });

    // The footer and the promo cards leave room for the floating bar; the simple layout has none.
    if (this.bar.matches(".purchase-bar")) {
      this.resizeObserver = new ResizeObserver(() => {
        document.documentElement.style.setProperty("--purchase-bar-height", `${this.bar.offsetHeight}px`);
      });
      this.resizeObserver.observe(this.bar);
    }

    if (new URL(window.location.href).searchParams.has("variant")) this.showMedia(this.idInput.dataset.mediaId, "instant");
  }

  disconnectedCallback() {
    this.controller?.abort();
    this.request?.abort();
    this.resizeObserver?.disconnect();
    document.documentElement.style.removeProperty("--purchase-bar-height");
  }

  /** The first dropdown still showing its "Select …" prompt. */
  get unanswered() {
    return [...this.form.querySelectorAll("[data-option] select")].find((select) => !select.value);
  }

  /** Every option's value id; an unanswered dropdown counts as its default. */
  selectedIds() {
    return [...this.form.querySelectorAll("[data-option]")].map((group) => {
      const select = group.querySelector("select");
      return select ? select.value || select.dataset.default : group.querySelector("input:checked")?.value;
    });
  }

  onOptionChange(target) {
    const chosen = target.matches("select") ? target.selectedOptions[0] : target;
    const productUrl = chosen?.dataset.productUrl;
    // Combined listings: the value belongs to another product.
    if (productUrl && productUrl.split("?")[0] !== this.dataset.productUrl.split("?")[0]) {
      window.location.assign(productUrl);
      return;
    }
    this.showError("");
    const name = target.closest("[data-option]").querySelector("[data-option-value]");
    if (name) name.textContent = target.dataset.name;
    this.pending = this.loadVariant();
  }

  async loadVariant() {
    this.request?.abort();
    const request = new AbortController();
    this.request = request;
    const url = new URL(this.dataset.productUrl, window.location.origin);
    url.search = "";
    url.searchParams.set("option_values", this.selectedIds().filter(Boolean).join(","));
    url.searchParams.set("section_id", this.dataset.sectionId);
    this.button.setAttribute("aria-busy", "true");

    try {
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error(response.statusText);
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const fresh = doc.querySelector("main-product");
      if (!fresh) throw new Error("Missing product section");
      this.applyVariant(fresh);
      return true;
    } catch (error) {
      if (error.name === "AbortError") return false;
      // The old variant no longer matches the choice, so it can't be bought.
      this.button.disabled = true;
      this.showError(this.string("load_error"));
      return false;
    } finally {
      if (this.request === request) this.button.removeAttribute("aria-busy");
    }
  }

  applyVariant(fresh) {
    const id = fresh.querySelector("[data-variant-id]");
    const button = fresh.querySelector("[data-add-button]");
    this.idInput.value = id.value;
    this.price.innerHTML = fresh.querySelector("[data-price]").innerHTML;
    this.button.textContent = button.textContent.trim();
    this.button.disabled = button.disabled;
    this.updateQuantityRules(fresh.querySelector("[data-quantity]"));

    // Availability depends on the other options, so labels and swatches refresh in place.
    for (const option of this.form.querySelectorAll("[data-option] option:not([value=''])")) {
      const label = fresh.querySelector(`[data-option] option[value="${CSS.escape(option.value)}"]`)?.textContent.trim();
      if (label && label !== option.textContent.trim()) option.textContent = label;
    }
    for (const input of this.form.querySelectorAll("[data-option] input")) {
      const match = fresh.querySelector(`[data-option] input[value="${CSS.escape(input.value)}"]`);
      if (match) input.toggleAttribute("data-unavailable", match.hasAttribute("data-unavailable"));
    }

    const mediaId = id.dataset.mediaId;
    if (mediaId && mediaId !== this.idInput.dataset.mediaId) {
      // The chosen photo stays; the gallery button restarts the marquee.
      this.track?.closest("scroll-slider").setPlaying?.(false);
      this.showMedia(mediaId);
    }
    this.idInput.dataset.mediaId = mediaId;

    if (id.value && !this.unanswered && !window.Shopify?.designMode) {
      const url = new URL(window.location.href);
      url.searchParams.set("variant", id.value);
      window.history.replaceState(window.history.state, "", url);
    }
  }

  /** Quantity rules can differ per variant. */
  updateQuantityRules(fresh) {
    const input = this.querySelector("[data-quantity]");
    if (!input || !fresh) return;
    for (const name of ["min", "max", "step"]) {
      if (fresh.hasAttribute(name)) input.setAttribute(name, fresh.getAttribute(name));
      else input.removeAttribute(name);
    }
    this.stepQuantity(0);
  }

  /** Changes the quantity within the variant's minimum, maximum and increment. */
  stepQuantity(direction) {
    const input = this.querySelector("[data-quantity]");
    const min = Number(input.min) || 1;
    const step = Number(input.step) || 1;
    const max = input.max ? Number(input.max) : Infinity;
    const wanted = (Number(input.value) || min) + direction * step;
    input.value = Math.min(Math.max(min + Math.round((wanted - min) / step) * step, min), max);
  }

  /** Simple layout: marks the thumbnail of the photo in view. */
  markThumb() {
    const index = Math.round(Math.abs(this.track.scrollLeft) / this.track.clientWidth);
    this.thumbs.forEach((thumb, i) => thumb.setAttribute("aria-current", String(i === index)));
  }

  /** Scrolls the strip, never the page, to a media item. */
  showMedia(id, behavior = "auto") {
    const slide = id && this.track?.querySelector(`[data-media-id="${CSS.escape(id)}"]`);
    if (!slide) return;
    const edge = getComputedStyle(this.track).direction === "rtl" ? "right" : "left";
    const distance = slide.getBoundingClientRect()[edge] - this.track.getBoundingClientRect()[edge];
    this.track.scrollBy({ left: distance, behavior });
  }

  string(key) {
    return this.querySelector("[data-strings]")?.content.querySelector(`[data-key="${key}"]`)?.textContent.trim() ?? "";
  }

  showError(message) {
    this.error.textContent = message;
    this.error.hidden = !message;
  }

  async onSubmit(event) {
    if (!window.themeCart) return;
    event.preventDefault();

    const missing = this.unanswered;
    if (missing) {
      this.showError(missing.dataset.prompt);
      missing.closest("custom-select")?.querySelector(".select__button")?.focus();
      return;
    }
    if (this.adding) return;
    this.adding = true;
    this.showError("");

    try {
      // A quick click right after a choice waits for that variant.
      if (this.pending && !(await this.pending)) return;
      if (this.button.disabled) return;
      this.button.setAttribute("aria-busy", "true");
      await window.themeCart.add(this.form.action, new FormData(this.form));
      window.themeCart.announce(this.string("added"));
    } catch (error) {
      this.showError(error.message || this.string("error"));
    } finally {
      this.adding = false;
      this.button.removeAttribute("aria-busy");
    }
  }
}

if (!customElements.get("main-product")) customElements.define("main-product", MainProduct);
