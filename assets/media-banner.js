/** <media-banner>: pause button for its looping video; starts paused with reduced motion. */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

class MediaBanner extends HTMLElement {
  connectedCallback() {
    this.video = this.querySelector("video");
    this.toggle = this.querySelector("[data-video-toggle]");
    if (!this.video || !this.toggle) return;
    this.toggle.hidden = false;
    this.setPaused(reducedMotion.matches);
    this.toggle.onclick = () => this.setPaused(!this.video.paused);
  }

  setPaused(paused) {
    if (paused) this.video.pause();
    else this.video.play().catch(() => {});
    this.toggle.classList.toggle("is-paused", paused);
    this.toggle.setAttribute("aria-label", paused ? this.toggle.dataset.labelPlay : this.toggle.dataset.labelPause);
  }
}

if (!customElements.get("media-banner")) customElements.define("media-banner", MediaBanner);
