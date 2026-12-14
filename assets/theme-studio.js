/*
 * Theme Studio — interactive previews for templates/page.theme-studio.liquid.
 *
 * Everything here is a local preview: the studio never writes settings.
 * Saved values are rendered by Liquid (so the page is complete without
 * JavaScript) and the theme editor re-renders the page whenever a setting
 * changes. Animation previews import the storefront engine
 * (assets/pride-motion.js) so what plays here is what ships.
 */

const studio = document.querySelector("[data-studio]");

if (studio) {
  initNavigation();
  initRanges();
  initColors();
  initTypography();
  initLayout();
  initAnimation();

  /* ---------------------------------------------------------------- */
  /* Navigation                                                        */
  /* ---------------------------------------------------------------- */

  function initNavigation() {
    const links = Array.from(studio.querySelectorAll("[data-studio-nav]"));
    const panels = links
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          links.forEach((link) => {
            const active = link.getAttribute("href") === `#${entry.target.id}`;
            if (active) link.setAttribute("aria-current", "true");
            else link.removeAttribute("aria-current");
          });
        }
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    panels.forEach((panel) => observer.observe(panel));
  }

  /* ---------------------------------------------------------------- */
  /* Shared range controls                                             */
  /* ---------------------------------------------------------------- */

  const FORMATS = {
    ratio: { value: (v) => `${v / 100}`, label: (v) => (v / 100).toFixed(2) },
    px: { value: (v) => `${v}px`, label: (v) => `${v}px` },
    "percent-em": { value: (v) => `${v / 100}em`, label: (v) => `${v}%` },
    "raw-px": { value: (v) => `${v}`, label: (v) => `${v}px` },
    ms: { value: (v) => `${v}ms`, label: (v) => `${v}ms` },
  };

  function rangeOutput(input) {
    const format = FORMATS[input.dataset.format] ?? FORMATS.px;
    const output = input.parentElement.querySelector("[data-range-output]");
    if (output) output.textContent = format.label(Number(input.value));
    return format.value(Number(input.value));
  }

  function initRanges() {
    studio.querySelectorAll("[data-studio-range]").forEach((input) => {
      rangeOutput(input);
      input.addEventListener("input", () => rangeOutput(input));
    });
  }

  /** Writes a range's value to a custom property on its preview scope. */
  function bindRangesTo(container, scope, after) {
    container.querySelectorAll("[data-studio-range]").forEach((input) => {
      const apply = () => {
        scope.style.setProperty(`--${input.dataset.var}`, rangeOutput(input));
        after?.(input);
      };
      input.addEventListener("input", apply);
    });
  }

  function resetRanges(container) {
    container.querySelectorAll("[data-studio-range]").forEach((input) => {
      input.value = input.dataset.saved;
      input.dispatchEvent(new Event("input"));
    });
  }

  function setPressed(buttons, active) {
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button === active)));
  }

  /* ---------------------------------------------------------------- */
  /* Colors                                                            */
  /* ---------------------------------------------------------------- */

  const ROLES = [
    "primary",
    "secondary",
    "accent",
    "background",
    "background-secondary",
    "foreground",
    "foreground-secondary",
    "border",
    "button",
    "button-text",
  ];

  function toHex(value) {
    const color = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(color)) {
      return `#${color.slice(1).replace(/./g, (c) => c + c)}`.toLowerCase();
    }
    const match = color.match(/\d+(\.\d+)?/g);
    if (!match) return "#000000";
    return `#${match
      .slice(0, 3)
      .map((n) => Math.round(Number(n)).toString(16).padStart(2, "0"))
      .join("")}`;
  }

  function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  function initColors() {
    const scope = studio.querySelector("[data-color-scope]");
    if (!scope) return;
    const palettes = Array.from(studio.querySelectorAll("[data-palette]"));
    const inputs = Array.from(studio.querySelectorAll("[data-color-role]"));
    const savedPalette = palettes.find((p) => p.getAttribute("aria-pressed") === "true");
    const contrastBox = studio.querySelector("[data-contrast]");
    const labels = {
      aaa: contrastBox?.dataset.labelAaa,
      aa: contrastBox?.dataset.labelAa,
      large: contrastBox?.dataset.labelLarge,
      fail: contrastBox?.dataset.labelFail,
    };

    const current = () =>
      Object.fromEntries(
        ROLES.map((role) => [
          role,
          toHex(getComputedStyle(scope).getPropertyValue(`--color-${role}`)),
        ]),
      );

    function render() {
      const colors = current();
      inputs.forEach((input) => (input.value = colors[input.dataset.colorRole]));
      studio.querySelectorAll("[data-color-hex]").forEach((output) => {
        output.textContent = colors[output.dataset.colorHex].toUpperCase();
      });
      studio.querySelectorAll("[data-contrast-pair]").forEach((item) => {
        const [fg, bg] = item.dataset.contrastPair.split(":");
        const ratio = contrast(colors[fg], colors[bg]);
        const grade = ratio >= 7 ? "aaa" : ratio >= 4.5 ? "aa" : ratio >= 3 ? "large" : "fail";
        const badge = item.querySelector("strong");
        badge.textContent = `${ratio.toFixed(2)}:1 · ${labels[grade]}`;
        badge.dataset.grade = grade === "fail" ? "fail" : grade === "large" ? "warn" : "pass";
      });
    }

    function applyPalette(button) {
      const values = button.dataset.colors.split(",");
      ROLES.forEach((role, i) => scope.style.setProperty(`--color-${role}`, values[i]));
      setPressed(palettes, button);
      render();
    }

    palettes.forEach((button) => button.addEventListener("click", () => applyPalette(button)));

    inputs.forEach((input) =>
      input.addEventListener("input", () => {
        scope.style.setProperty(`--color-${input.dataset.colorRole}`, input.value);
        setPressed(
          palettes,
          palettes.find((p) => p.dataset.palette === "custom"),
        );
        render();
      }),
    );

    studio.querySelector("[data-color-reset]")?.addEventListener("click", () => {
      ROLES.forEach((role) => scope.style.removeProperty(`--color-${role}`));
      setPressed(palettes, savedPalette);
      render();
    });

    render();
  }

  /* ---------------------------------------------------------------- */
  /* Typography                                                        */
  /* ---------------------------------------------------------------- */

  function initTypography() {
    const scope = studio.querySelector("[data-type-scope]");
    if (!scope) return;
    const panel = scope.closest(".studio-panel");
    const pairings = Array.from(panel.querySelectorAll("[data-pairing]"));
    const savedPairing = pairings.find((p) => p.getAttribute("aria-pressed") === "true");
    const families = {
      heading: panel.querySelector('[data-type-family="heading"]'),
      body: panel.querySelector('[data-type-family="body"]'),
    };
    const savedFamilies = {
      heading: families.heading?.textContent,
      body: families.body?.textContent,
    };

    function updateSizes() {
      scope.querySelectorAll("[data-type-size]").forEach((label) => {
        const sample = scope.querySelector(`.studio-ladder__sample--h${label.dataset.typeSize}`);
        label.textContent = `${parseFloat(getComputedStyle(sample).fontSize).toFixed(1)}px`;
      });
    }

    const firstFamily = (stack) => stack.split(",")[0].replace(/['"]/g, "").trim();

    pairings.forEach((button) =>
      button.addEventListener("click", () => {
        scope.style.setProperty("--font-heading--family", button.dataset.heading);
        scope.style.setProperty("--font-primary--family", button.dataset.body);
        if (families.heading) families.heading.textContent = firstFamily(button.dataset.heading);
        if (families.body) families.body.textContent = firstFamily(button.dataset.body);
        setPressed(pairings, button);
        requestAnimationFrame(updateSizes);
      }),
    );

    bindRangesTo(panel, scope, () => requestAnimationFrame(updateSizes));

    panel.querySelectorAll("[data-type-weight]").forEach((select) =>
      select.addEventListener("change", () => {
        const name = select.dataset.typeWeight === "heading" ? "heading" : "primary";
        scope.style.setProperty(`--font-${name}--weight`, select.value);
      }),
    );

    panel.querySelector("[data-type-reset]")?.addEventListener("click", () => {
      resetRanges(panel);
      [
        "--font-heading--family",
        "--font-primary--family",
        "--font-heading--weight",
        "--font-primary--weight",
      ].forEach((prop) => scope.style.removeProperty(prop));
      panel
        .querySelectorAll("[data-type-weight]")
        .forEach((select) => (select.value = select.dataset.saved));
      if (families.heading) families.heading.textContent = savedFamilies.heading;
      if (families.body) families.body.textContent = savedFamilies.body;
      setPressed(pairings, savedPairing);
      requestAnimationFrame(updateSizes);
    });

    document.fonts?.ready.then(updateSizes);
    updateSizes();
  }

  /* ---------------------------------------------------------------- */
  /* Container                                                         */
  /* ---------------------------------------------------------------- */

  function initLayout() {
    const diagram = studio.querySelector("[data-diagram]");
    if (!diagram) return;
    const panel = diagram.closest(".studio-panel");
    const devices = Array.from(panel.querySelectorAll("[data-device]")).filter(
      (el) => el.tagName === "BUTTON",
    );
    const options = Array.from(panel.querySelectorAll("[data-layout-option]"));
    const label = (name) => diagram.querySelector(`[data-diagram-label="${name}"]`);

    function updateLabels() {
      const style = diagram.style;
      const mobile = diagram.dataset.device === "mobile";
      const spacing = Number(style.getPropertyValue("--s"));
      const shownSpacing = mobile ? Math.round(spacing * 0.6) : spacing;
      const gutter = mobile ? style.getPropertyValue("--gm") : style.getPropertyValue("--gd");
      const width =
        diagram.dataset.layout === "full" ? "100%" : `${style.getPropertyValue("--w")}px`;
      label("spacing").textContent = `${shownSpacing}px`;
      label("spacing-2").textContent = `${shownSpacing}px`;
      label("spacing-legend").textContent = `${shownSpacing}px`;
      label("gutter").textContent = `${gutter.trim()}px`;
      label("width").textContent = mobile ? "100%" : width;
    }

    bindRangesTo(panel, diagram, updateLabels);

    devices.forEach((button) =>
      button.addEventListener("click", () => {
        diagram.dataset.device = button.dataset.device;
        setPressed(devices, button);
        updateLabels();
      }),
    );

    options.forEach((option) =>
      option.addEventListener("change", () => {
        diagram.dataset.layout = option.value;
        updateLabels();
      }),
    );

    panel.querySelector("[data-layout-reset]")?.addEventListener("click", () => {
      resetRanges(panel);
      const savedOption = options.find((option) => option.hasAttribute("data-saved"));
      if (savedOption) {
        savedOption.checked = true;
        diagram.dataset.layout = savedOption.value;
      }
      updateLabels();
    });

    updateLabels();
  }

  /* ---------------------------------------------------------------- */
  /* Animation                                                         */
  /* ---------------------------------------------------------------- */

  async function initAnimation() {
    const panel = studio.querySelector("[data-motion-panel]");
    if (!panel) return;

    const { MotionRun, ScrollEffect, STYLES, prefersReducedMotion } = await import(
      studio.dataset.motionModule
    );

    const reduced = prefersReducedMotion();
    if (reduced) panel.querySelector("[data-reduced-notice]")?.removeAttribute("hidden");

    const controls = panel.querySelector("[data-motion-controls]");
    const styleSelect = panel.querySelector("[data-motion-style]");
    const timing = () => {
      const value = (id) => Number(controls.querySelector(`[data-studio-range="${id}"]`).value);
      return {
        duration: value("animation_speed"),
        delay: value("animation_delay"),
        stagger: value("animation_stagger"),
        style: styleSelect.value,
        reduced,
      };
    };

    const stages = new Map();

    function scrubScroller(scroller, duration) {
      const max = scroller.scrollHeight - scroller.clientHeight;
      scroller.scrollTop = 0;
      if (reduced) return;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        scroller.scrollTop = eased * max;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    function setupScrollStage(stage) {
      const scroller = stage.querySelector("[data-scroller]");
      const distance = STYLES[timing().style]?.distance ?? 1;
      stage.querySelectorAll("[data-motion-target]").forEach((target, index) => {
        new ScrollEffect(target, stage.dataset.effect, {
          root: scroller,
          distance,
          index,
          image: target.hasAttribute("data-motion-image"),
        });
      });
      return { scroller };
    }

    function play(stage) {
      const effect = stage.dataset.effect;

      if (stage.hasAttribute("data-scroll-stage")) {
        let state = stages.get(stage);
        if (!state) {
          state = setupScrollStage(stage);
          stages.set(stage, state);
        }
        scrubScroller(state.scroller, Math.max(2400, timing().duration * 3));
        return;
      }

      stages.get(stage)?.forEach((run) => run.cancel());
      const targets = Array.from(stage.querySelectorAll("[data-motion-target]"));
      const runs = targets.map(
        (target, index) => new MotionRun(target, effect, { ...timing(), index }),
      );
      stages.set(stage, runs);
      runs.forEach((run) => run.replay());
    }

    const playButtons = Array.from(panel.querySelectorAll("[data-play]"));
    const replayLabel = panel.dataset.replayLabel;

    playButtons.forEach((button) => {
      const stage = button.closest("[data-motion-card-preview]")?.querySelector("[data-stage]");
      if (!stage) return;

      // Scroll stages are live as soon as they exist, so visitors can scroll them by hand.
      if (stage.hasAttribute("data-scroll-stage")) stages.set(stage, setupScrollStage(stage));

      button.addEventListener("click", () => {
        play(stage);
        if (replayLabel) button.textContent = replayLabel;
      });
    });

    panel.querySelector("[data-replay-all]")?.addEventListener("click", () => {
      panel.querySelectorAll("[data-stage][data-effect]").forEach((stage) => play(stage));
    });

    panel.querySelector("[data-motion-reset]")?.addEventListener("click", () => {
      resetRanges(controls);
      styleSelect.value = styleSelect.dataset.saved;
    });

    // Present each stage in its start state, ready to play.
    panel
      .querySelectorAll("[data-stage][data-effect]:not([data-scroll-stage])")
      .forEach((stage) => {
        const targets = Array.from(stage.querySelectorAll("[data-motion-target]"));
        const runs = targets.map(
          (target, index) => new MotionRun(target, stage.dataset.effect, { ...timing(), index }),
        );
        stages.set(stage, runs);
        // Play once when the stage first scrolls into view.
        const observer = new IntersectionObserver(
          (entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            observer.disconnect();
            if (!reduced) runs.forEach((run) => run.replay());
          },
          { threshold: 0.5 },
        );
        observer.observe(stage);
      });
  }
}
