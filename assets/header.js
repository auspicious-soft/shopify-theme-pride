/**
 * Header country selector (sections/header.liquid).
 *
 * Progressive enhancement: the localization form works without JavaScript
 * through its <noscript> submit button. This element submits the form as soon
 * as a country is picked. As a custom element it sets itself up again
 * whenever the theme editor re-renders the section.
 */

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

if (!customElements.get("localization-form")) {
  customElements.define("localization-form", LocalizationForm);
}
