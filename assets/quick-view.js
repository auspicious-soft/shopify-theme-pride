/**
 * Quick add and quick view for product cards (snippets/product-card.liquid,
 * sections/quick-view.liquid).
 *
 * - "Add to cart" (product without options): the card's form posts to the
 *   cart with fetch. Without JavaScript it is an ordinary form post.
 * - "Choose options": fetches the quick-view section for that product
 *   through the Section Rendering API and shows it in a modal <dialog>.
 *   <quick-view-product> then handles option picking, the image, quantity
 *   and adding to the cart.
 *
 * Both add paths ask the cart for the header (and cart drawer) sections in
 * the same request. A `cart:updated` event carries the response; its
 * listener here swaps in the fresh bag link, and cart-drawer.js its content.
 */

const SECTION_ID = "quick-view";

/* ---------- Cart helpers ---------- */

let statusRegion;
function announce(message) {
  if (!message) return;
  if (!statusRegion) {
    statusRegion = document.createElement("div");
    statusRegion.className = "quick-view-status";
    statusRegion.setAttribute("role", "status");
    document.body.append(statusRegion);
  }
  statusRegion.textContent = "";
  requestAnimationFrame(() => {
    statusRegion.textContent = message;
  });
}

function updateHeader(html) {
  if (!html) return;
  const fresh = new DOMParser().parseFromString(html, "text/html").querySelector(".site-header__bag");
  const current = document.querySelector(".site-header__bag");
  if (fresh && current) current.innerHTML = fresh.innerHTML;
}

document.addEventListener("cart:updated", (event) => updateHeader(event.detail?.sections?.header));

async function addToCart(url, formData) {
  formData.append("sections", document.getElementById("CartDrawer") ? "header,cart-drawer" : "header");
  formData.append("sections_url", window.location.pathname);
  const response = await fetch(url, {
    method: "POST",
    headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: formData,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.status) {
    throw new Error(data.description || data.message || "");
  }
  document.dispatchEvent(new CustomEvent("cart:updated", { bubbles: true, detail: data }));
  return data;
}

/* ---------- Card "Add to cart" ---------- */

document.addEventListener("submit", async (event) => {
  const form = event.target.closest?.("form[data-quick-add]");
  if (!form) return;
  event.preventDefault();

  const button = form.querySelector('[type="submit"]');
  if (button?.getAttribute("aria-busy") === "true") return;
  button?.setAttribute("aria-busy", "true");

  try {
    await addToCart(form.action, new FormData(form));
    announce(form.dataset.addedLabel);
  } catch (error) {
    announce(error.message || form.dataset.errorLabel);
  } finally {
    button?.removeAttribute("aria-busy");
  }
});

/* ---------- Quick view dialog ---------- */

let dialog;
let request;

function getDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.className = "quick-view-dialog";
  dialog.setAttribute("scroll-lock", "");
  dialog.addEventListener("click", (event) => {
    // A click on the backdrop lands on the dialog element itself.
    if (event.target === dialog || event.target.closest("[data-quick-view-close]")) dialog.close();
  });
  dialog.addEventListener("close", () => {
    request?.abort();
  });
  document.body.append(dialog);
  return dialog;
}

function schemeClass(element) {
  const scheme = element.closest('[class*="color-scheme-"], [class*=" color-"]');
  return [...(scheme?.classList ?? [])].find((name) => name.startsWith("color-")) ?? "";
}

async function openQuickView(trigger) {
  const url = new URL(trigger.dataset.quickView, window.location.origin);
  url.searchParams.set("section_id", SECTION_ID);

  request?.abort();
  request = new AbortController();
  trigger.setAttribute("aria-busy", "true");

  try {
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) throw new Error(response.statusText);
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    const content = doc.querySelector("quick-view-product");
    if (!content) throw new Error("Missing quick view");

    const modal = getDialog();
    modal.className = `quick-view-dialog ${schemeClass(trigger)}`.trim();
    modal.replaceChildren(...doc.querySelectorAll('link[rel="stylesheet"]'), content);
    modal.setAttribute("aria-labelledby", content.dataset.titleId);
    if (!modal.open) modal.showModal();
  } catch (error) {
    if (error.name !== "AbortError") window.location.href = trigger.dataset.quickView;
  } finally {
    trigger.removeAttribute("aria-busy");
  }
}

document.addEventListener("click", (event) => {
  const trigger = event.target.closest?.("[data-quick-view]");
  if (!trigger) return;
  event.preventDefault();
  openQuickView(trigger);
});

/* ---------- Quick view content ---------- */

function formatMoney(cents, format) {
  const value = Number(cents) / 100;
  const number = (decimals, thousands, decimal) => {
    const [whole, fraction] = value.toFixed(decimals).split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
    return fraction ? `${grouped}${decimal}${fraction}` : grouped;
  };
  return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, key) => {
    switch (key) {
      case "amount_no_decimals":
        return number(0, ",", ".");
      case "amount_with_comma_separator":
        return number(2, ".", ",");
      case "amount_no_decimals_with_comma_separator":
        return number(0, ".", ",");
      case "amount_with_apostrophe_separator":
        return number(2, "'", ".");
      case "amount_with_space_separator":
        return number(2, " ", ",");
      default:
        return number(2, ",", ".");
    }
  });
}

class QuickViewProduct extends HTMLElement {
  connectedCallback() {
    this.variants = JSON.parse(this.querySelector("[data-variants]")?.textContent || "[]");
    this.strings = Object.fromEntries(
      [...(this.querySelector("[data-strings]")?.content.querySelectorAll("[data-key]") ?? [])].map((el) => [
        el.dataset.key,
        el.textContent.trim(),
      ]),
    );
    this.form = this.querySelector("[data-quick-view-form]");
    this.submit = this.querySelector("[data-add-button]");
    this.error = this.querySelector("[data-error]");
    this.image = this.querySelector(".quick-view__image");

    this.controller = new AbortController();
    const { signal } = this.controller;

    this.addEventListener("change", (event) => {
      if (event.target.matches(".quick-view__radio")) this.onOptionChange();
    }, { signal });
    this.addEventListener("click", (event) => {
      const thumb = event.target.closest(".quick-view__thumb");
      if (thumb) this.showImage(thumb);
      const step = event.target.closest("[data-step]");
      if (step) this.stepQuantity(Number(step.dataset.step));
    }, { signal });
    this.form?.addEventListener("submit", (event) => this.onSubmit(event), { signal });
  }

  disconnectedCallback() {
    this.controller?.abort();
  }

  selectedOptions() {
    return [...this.querySelectorAll("[data-option-index]")].map(
      (fieldset) => fieldset.querySelector(".quick-view__radio:checked")?.value,
    );
  }

  onOptionChange() {
    const selected = this.selectedOptions();
    for (const fieldset of this.querySelectorAll("[data-option-index]")) {
      const label = fieldset.querySelector("[data-option-selected]");
      if (label) label.textContent = selected[Number(fieldset.dataset.optionIndex)] ?? "";
    }

    const variant = this.variants.find((item) =>
      selected.every((value, index) => item.options[index] === value),
    );
    this.updateVariant(variant);
  }

  updateVariant(variant) {
    const format = this.dataset.moneyFormat || "${{amount}}";
    const price = this.querySelector("[data-price]");
    const compare = this.querySelector("[data-compare-price]");
    this.error.hidden = true;

    if (!variant) {
      this.submit.disabled = true;
      this.submit.textContent = this.strings.unavailable;
      return;
    }

    this.querySelector("[data-variant-id]").value = variant.id;
    price.textContent = formatMoney(variant.price, format);
    const onSale = variant.compare_at_price > variant.price;
    compare.hidden = !onSale;
    if (onSale) compare.textContent = formatMoney(variant.compare_at_price, format);

    this.submit.disabled = !variant.available;
    this.submit.textContent = variant.available ? this.strings.add : this.strings.sold_out;

    const imageId = variant.featured_image?.id;
    const thumb = imageId && this.querySelector(`.quick-view__thumb[data-image-id="${imageId}"]`);
    if (thumb) this.showImage(thumb);
  }

  showImage(thumb) {
    if (!this.image) return;
    this.image.srcset = thumb.dataset.srcset ?? "";
    this.image.src = thumb.dataset.src ?? this.image.src;
    this.image.alt = thumb.dataset.alt ?? "";
    for (const button of this.querySelectorAll(".quick-view__thumb")) {
      button.setAttribute("aria-pressed", String(button === thumb));
    }
  }

  stepQuantity(change) {
    const input = this.querySelector(".quick-view__quantity-input");
    input.value = Math.max(1, (Number(input.value) || 1) + change);
  }

  async onSubmit(event) {
    event.preventDefault();
    if (this.submit.disabled || this.submit.getAttribute("aria-busy") === "true") return;
    this.submit.setAttribute("aria-busy", "true");
    this.error.hidden = true;

    try {
      await addToCart(this.form.action, new FormData(this.form));
      this.closest("dialog")?.close();
      announce(this.strings.added);
    } catch (error) {
      this.error.textContent = error.message || this.strings.error;
      this.error.hidden = false;
    } finally {
      this.submit.removeAttribute("aria-busy");
    }
  }
}

if (!customElements.get("quick-view-product")) {
  customElements.define("quick-view-product", QuickViewProduct);
}
