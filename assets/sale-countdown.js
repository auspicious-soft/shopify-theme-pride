/**
 * Sale countdown timer (sections/sale-countdown.liquid).
 *
 * Progressive enhancement: the server renders the time left when the page
 * was built, so the timer reads correctly without JavaScript. This element
 * counts down every second from `data-end` (Unix seconds, computed in the
 * store's time zone by Liquid). When time runs out it applies
 * `data-ended-behavior`: keep the zeros, hide the timer, or hide the whole
 * section (never in the theme editor). The ended message, when set, appears
 * in place of the running timer.
 */

const UNITS = ["days", "hours", "minutes", "seconds"];

class SaleCountdown extends HTMLElement {
  connectedCallback() {
    this.end = Number(this.dataset.end) * 1000;
    if (!this.end) return;

    this.timer = this.querySelector("[data-countdown-timer]");
    this.message = this.querySelector("[data-countdown-ended]");
    this.values = Object.fromEntries(
      UNITS.map((unit) => [unit, this.querySelector(`[data-countdown-${unit}]`)]),
    );

    this.tick();
    if (this.end > Date.now()) {
      this.interval = setInterval(() => this.tick(), 1000);
    }
  }

  disconnectedCallback() {
    clearInterval(this.interval);
  }

  tick() {
    const remaining = Math.max(0, Math.floor((this.end - Date.now()) / 1000));
    const parts = {
      days: Math.floor(remaining / 86400),
      hours: Math.floor((remaining % 86400) / 3600),
      minutes: Math.floor((remaining % 3600) / 60),
      seconds: remaining % 60,
    };

    for (const unit of UNITS) {
      const el = this.values[unit];
      const text = String(parts[unit]).padStart(2, "0");
      if (el && el.textContent !== text) el.textContent = text;
    }

    if (remaining === 0) this.finish();
  }

  finish() {
    clearInterval(this.interval);
    const behavior = this.dataset.endedBehavior;

    if (behavior === "hide_section" && !this.hasAttribute("data-design-mode")) {
      const section = this.closest(".shopify-section") ?? this;
      section.hidden = true;
      return;
    }
    if (behavior === "hide_timer" && this.timer) this.timer.hidden = true;
    if (this.message) this.message.hidden = false;
  }
}

if (!customElements.get("sale-countdown")) {
  customElements.define("sale-countdown", SaleCountdown);
}
