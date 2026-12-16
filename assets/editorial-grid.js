/**
 * Editorial grid video tiles (sections/editorial-grid.liquid).
 *
 * Shopify-hosted videos autoplay muted on loop. This script reveals a
 * pause/play button for each (motion over five seconds needs a way to stop
 * it), and pauses them for visitors who prefer reduced motion. YouTube and
 * Vimeo embeds switch to their non-autoplaying player, with its own
 * controls, for those visitors.
 */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function setPaused(toggle, video, paused) {
  if (paused) video.pause();
  else video.play().catch(() => {});
  toggle.classList.toggle("is-paused", paused);
  toggle.setAttribute("aria-label", paused ? toggle.dataset.labelPlay : toggle.dataset.labelPause);
}

function init(root = document) {
  for (const tile of root.querySelectorAll(".editorial-grid__tile--video:not([data-video-ready])")) {
    tile.dataset.videoReady = "";

    const video = tile.querySelector(".editorial-grid__video");
    const toggle = tile.querySelector(".editorial-grid__video-toggle");
    if (video && toggle) {
      toggle.hidden = false;
      setPaused(toggle, video, reducedMotion.matches);
      toggle.addEventListener("click", () => setPaused(toggle, video, !video.paused));
    }

    const embed = tile.querySelector(".editorial-grid__embed");
    if (embed && reducedMotion.matches && embed.dataset.stillSrc) {
      embed.src = embed.dataset.stillSrc;
      embed.classList.add("is-still");
    }
  }
}

init();
// Theme editor: sections re-render without a page load.
document.addEventListener("shopify:section:load", (event) => init(event.target));
