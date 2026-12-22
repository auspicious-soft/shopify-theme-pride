/*
 * Pride motion — the theme's animation engine.
 *
 * One module, two consumers:
 * - The storefront: when `#pride-motion-config` is on the page (rendered by
 *   snippets/motion-settings.liquid only while the master switch is on),
 *   the module reads the config and animates headings, paragraphs,
 *   sections, cards and images as they scroll into view.
 * - The Theme Studio page: imports `MotionRun` and `ScrollEffect` to play
 *   on-demand previews with exactly the same effects.
 *
 * Effects use the Web Animations API, so every run can be replayed. A run
 * that finishes cancels its animations, which hands styling back to CSS.
 */

export const STYLES = {
  silk: { easing: "cubic-bezier(0.25, 1, 0.5, 1)", distance: 0.6, durationScale: 1.1 },
  editorial: { easing: "cubic-bezier(0.16, 1, 0.3, 1)", distance: 1, durationScale: 1 },
  snappy: { easing: "cubic-bezier(0.2, 0.9, 0.1, 1)", distance: 0.8, durationScale: 0.7 },
  spring: { easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", distance: 1.1, durationScale: 1 },
};

export const SCROLL_EFFECTS = ["parallax", "horizontal-scroll"];

const INTERACTIVE = "a, button, input, select, textarea, [tabindex]";
const MAX_SPLIT_WORDS = 150;
const MOBILE_QUERY = "(max-width: 749px)";

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

/* ------------------------------------------------------------------ */
/* Text splitting                                                      */
/* ------------------------------------------------------------------ */

const originals = new WeakMap();

/**
 * Restores an element that was split into words or characters.
 * @param {HTMLElement} el
 */
export function unsplit(el) {
  const nodes = originals.get(el);
  if (!nodes) return;
  el.replaceChildren(...nodes);
  originals.delete(el);
  delete el.dataset.motionSplit;
}

/**
 * Splits an element's text into word (and optionally character) spans.
 * The animated copy is aria-hidden; a visually hidden copy of the original
 * text keeps the content readable by assistive technology. Elements with
 * interactive descendants or very long text are left untouched.
 *
 * @returns {{ words: HTMLElement[], chars: HTMLElement[] } | null}
 */
function splitText(el, { chars = false, mask = false } = {}) {
  const mode = `${chars ? "chars" : "words"}${mask ? "-mask" : ""}`;
  if (el.dataset.motionSplit && el.dataset.motionSplit !== mode) unsplit(el);

  if (!el.dataset.motionSplit) {
    if (el.querySelector(INTERACTIVE)) return null;
    const text = el.textContent.trim();
    if (!text || text.split(/\s+/).length > MAX_SPLIT_WORDS) return null;

    originals.set(el, Array.from(el.childNodes));

    const visual = document.createElement("span");
    visual.className = "motion-split";
    visual.setAttribute("aria-hidden", "true");
    visual.append(...Array.from(el.childNodes, (node) => node.cloneNode(true)));

    const walker = document.createTreeWalker(visual, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    for (const node of textNodes) {
      const fragment = document.createDocumentFragment();
      for (const part of node.data.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          fragment.append(" ");
          continue;
        }
        const word = document.createElement("span");
        word.className = "motion-word";
        if (chars) {
          for (const character of part) {
            const span = document.createElement("span");
            span.className = "motion-char";
            span.textContent = character;
            word.append(span);
          }
        } else {
          word.textContent = part;
        }
        const wrapper = document.createElement("span");
        wrapper.className = mask ? "motion-mask" : "motion-word-wrap";
        wrapper.append(word);
        fragment.append(wrapper);
      }
      node.replaceWith(fragment);
    }

    const readable = document.createElement("span");
    readable.className = "motion-sr";
    readable.textContent = text;

    el.replaceChildren(visual, readable);
    el.dataset.motionSplit = mode;
  }

  return {
    words: Array.from(el.querySelectorAll(".motion-word")),
    chars: Array.from(el.querySelectorAll(".motion-char")),
  };
}

/** Groups words into visual lines by their rendered top offset. */
function lineIndexes(words) {
  let line = -1;
  let lastTop = null;
  return words.map((word) => {
    const top = word.parentElement.getBoundingClientRect().top;
    if (lastTop === null || Math.abs(top - lastTop) > 4) {
      line += 1;
      lastTop = top;
    }
    return line;
  });
}

/* ------------------------------------------------------------------ */
/* Timed effects                                                       */
/* ------------------------------------------------------------------ */

const px = (value, o) => `${Math.round(value * o.distance)}px`;

const fade = (el) => [{ target: el, keyframes: [{ opacity: 0 }, { opacity: 1 }] }];

const fadeUp = (el, o) => [
  {
    target: el,
    keyframes: [
      { opacity: 0, transform: `translate3d(0, ${px(36, o)}, 0)` },
      { opacity: 1, transform: "none" },
    ],
  },
];

/** Keeps a long run of words or characters within a sensible total time. */
const stepFor = (count, preferred, budget) => Math.min(preferred, budget / Math.max(count, 1));

const BUILDERS = {
  "fade-up": fadeUp,

  kinetic(el, o) {
    const split = splitText(el, { chars: true, mask: true });
    if (!split) return fadeUp(el, o);
    const step = stepFor(split.chars.length, Math.max(14, o.stagger / 2.5), 900);
    return split.chars.map((char, i) => ({
      target: char,
      delay: i * step,
      durationScale: 0.85,
      keyframes: [
        { opacity: 0, transform: "translate3d(0, 115%, 0) rotate(12deg)" },
        { opacity: 1, transform: "none" },
      ],
    }));
  },

  "word-reveal"(el, o) {
    const split = splitText(el);
    if (!split) return fadeUp(el, o);
    const step = stepFor(split.words.length, Math.max(20, o.stagger), 1200);
    return split.words.map((word, i) => ({
      target: word,
      delay: i * step,
      keyframes: [
        { opacity: 0, transform: `translate3d(0, ${0.5 * o.distance}em, 0)`, filter: "blur(8px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
    }));
  },

  "line-reveal"(el, o) {
    const split = splitText(el, { mask: true });
    if (!split) return fadeUp(el, o);
    return split.words.map((word) => ({
      target: word,
      line: true,
      keyframes: [{ transform: "translate3d(0, 110%, 0)" }, { transform: "none" }],
    }));
  },

  cinematic: (el) => [
    {
      target: el,
      durationScale: 1.5,
      keyframes: [
        {
          opacity: 0,
          clipPath: "inset(14% 10% 14% 10%)",
          transform: "scale(1.22)",
          filter: "brightness(0.55) saturate(0.6)",
        },
        { opacity: 1, offset: 0.35 },
        {
          opacity: 1,
          clipPath: "inset(0% 0% 0% 0%)",
          transform: "scale(1)",
          filter: "brightness(1) saturate(1)",
        },
      ],
    },
  ],

  split: (el) => [
    {
      target: el,
      durationScale: 1.3,
      keyframes: [
        { clipPath: "inset(0% 50% 0% 50%)", transform: "scale(1.08)" },
        { clipPath: "inset(0% 0% 0% 0%)", transform: "scale(1)" },
      ],
    },
  ],

  circular: (el) => [
    {
      target: el,
      durationScale: 1.3,
      keyframes: [{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }],
    },
  ],

  layered: (el, o) => {
    // Alternate the tilt between neighbouring cards for a dealt-deck feel.
    // A card that is its wrapper’s only child (a link in a <li>) counts by its wrapper.
    let node = el;
    while (node.parentElement?.children.length === 1 && node.parentElement.parentElement) node = node.parentElement;
    const siblingIndex = node.parentElement ? Array.prototype.indexOf.call(node.parentElement.children, node) : 0;
    return [
      {
        target: el,
        durationScale: 1.2,
        keyframes: [
          {
            opacity: 0,
            transform: `translate3d(0, ${px(80, o)}, 0) scale(0.9) rotate(${siblingIndex % 2 ? 3 : -3}deg)`,
            filter: "blur(4px)",
          },
          { opacity: 1, transform: "none", filter: "blur(0)" },
        ],
      },
    ];
  },
};

/**
 * Resolves user-facing timing settings into animation timing.
 * @param {object} options
 * @param {number} [options.duration] - ms
 * @param {number} [options.delay] - ms before the run starts
 * @param {number} [options.stagger] - ms between items in a group
 * @param {string} [options.style] - key of STYLES
 * @param {boolean} [options.reduced] - use a plain fade
 * @param {number} [options.index] - position within a group, for stagger
 */
export function resolveOptions(options = {}) {
  const style = STYLES[options.style] ?? STYLES.editorial;
  return {
    duration: (options.duration ?? 900) * style.durationScale,
    delay: options.delay ?? 0,
    stagger: options.stagger ?? 60,
    easing: style.easing,
    distance: style.distance,
    reduced: Boolean(options.reduced),
    index: options.index ?? 0,
  };
}

/**
 * A replayable entrance animation on one element.
 * `prepare()` holds the element in its start state; `play()` runs it.
 */
export class MotionRun {
  constructor(el, effect, options = {}) {
    this.el = el;
    this.effect = effect;
    this.options = resolveOptions(options);
    this.items = null;
    this.animations = [];
    this.token = null;
  }

  build() {
    if (this.items) return this.items;
    const builder = this.options.reduced ? fade : (BUILDERS[this.effect] ?? fadeUp);
    this.items = builder(this.el, this.options);
    return this.items;
  }

  prepare() {
    this.cancel();
    const o = this.options;
    this.animations = this.build().map((item) => {
      const animation = item.target.animate(item.keyframes, {
        duration: o.duration * (item.durationScale ?? 1),
        delay: o.delay + (item.delay ?? 0),
        easing: o.easing,
        fill: "both",
      });
      animation.pause();
      animation.currentTime = 0;
      return animation;
    });
    return this;
  }

  play() {
    if (!this.animations.length) this.prepare();
    const o = this.options;
    const groupDelay = o.delay + o.index * o.stagger;
    const lines = this.items.some((item) => item.line)
      ? lineIndexes(this.items.map((item) => item.target))
      : null;
    const lineStep = Math.max(90, o.stagger * 2);

    this.animations.forEach((animation, i) => {
      const item = this.items[i];
      const delay = groupDelay + (lines ? lines[i] * lineStep : (item.delay ?? 0));
      animation.effect.updateTiming({ delay });
      animation.play();
    });

    const token = {};
    this.token = token;
    return Promise.all(this.animations.map((animation) => animation.finished))
      .then(() => {
        if (this.token === token) this.release();
      })
      .catch(() => {});
  }

  replay() {
    this.prepare();
    return this.play();
  }

  /** Drops the finished animations so styles come from CSS again. */
  release() {
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
  }

  cancel() {
    this.token = null;
    this.release();
  }
}

/* ------------------------------------------------------------------ */
/* Scroll-linked effects                                               */
/* ------------------------------------------------------------------ */

const controllers = new Map();

class ScrollController {
  constructor(root) {
    this.root = root;
    this.items = new Set();
    this.queued = false;
    const queue = () => this.queue();
    (root ?? window).addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
  }

  add(item) {
    this.items.add(item);
    this.queue();
  }

  delete(item) {
    this.items.delete(item);
  }

  queue() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      const viewport = this.root
        ? this.root.getBoundingClientRect()
        : { top: 0, height: window.innerHeight };
      this.items.forEach((item) => item.update(viewport));
    });
  }
}

/**
 * Transforms an element continuously as it moves through a scroll
 * container (the window by default).
 * - parallax: drifts vertically against the scroll. Images are scaled so
 *   the drift never exposes an edge of their clipping parent.
 * - horizontal-scroll: slides in horizontally as it enters the viewport.
 */
export class ScrollEffect {
  constructor(el, effect, { root = null, distance = 1, index = 0, image = false } = {}) {
    this.el = el;
    this.effect = effect;
    this.distance = distance;
    this.direction = index % 2 ? -1 : 1;
    this.image = image;
    this.controller = controllers.get(root) ?? new ScrollController(root);
    controllers.set(root, this.controller);
    el.style.willChange = "transform";
    this.controller.add(this);
  }

  update(viewport) {
    const rect = this.el.getBoundingClientRect();
    const top = rect.top - viewport.top;

    if (this.effect === "parallax") {
      const progress = clamp((viewport.height - top) / (viewport.height + rect.height));
      const shift = (0.5 - progress) * 2;
      this.el.style.transform = this.image
        ? `translate3d(0, ${(shift * 7 * this.distance).toFixed(2)}%, 0) scale(1.2)`
        : `translate3d(0, ${(shift * 48 * this.distance).toFixed(1)}px, 0)`;
    } else {
      const progress = clamp((viewport.height - top) / (viewport.height * 0.75));
      const eased = 1 - (1 - progress) ** 3;
      const x = (1 - eased) * 18 * this.distance * this.direction;
      this.el.style.transform = `translate3d(${x.toFixed(2)}%, 0, 0)`;
      this.el.style.opacity = (0.25 + 0.75 * eased).toFixed(3);
    }
  }

  destroy() {
    this.controller.delete(this);
    this.el.style.removeProperty("transform");
    this.el.style.removeProperty("opacity");
    this.el.style.removeProperty("will-change");
  }
}

/** Whether an element clips its overflow, so a scaled child stays inside. */
/** The image's frame: its nearest ancestor with a box (a <picture> with display: contents has none). */
export function frameOf(el) {
  let frame = el.parentElement;
  while (frame?.parentElement && getComputedStyle(frame).display === "contents") frame = frame.parentElement;
  return frame;
}

export function clipsOverflow(el) {
  if (!el) return false;
  const { overflow, overflowY } = getComputedStyle(el);
  return /hidden|clip/.test(overflow) || /hidden|clip/.test(overflowY);
}

/* ------------------------------------------------------------------ */
/* Storefront                                                          */
/* ------------------------------------------------------------------ */

function inViewport(el) {
  const rect = el.getBoundingClientRect();
  return rect.top < window.innerHeight && rect.bottom > 0;
}

/**
 * True when the CSS failsafe has already revealed an on-screen element (a
 * slow script load): it is left alone rather than hidden again. Elements the
 * pre-paint gate still hides animate in, however late the script arrives.
 */
function alreadyShown(el) {
  return inViewport(el) && Number(getComputedStyle(el).opacity) > 0.1;
}

/**
 * Starts the storefront engine. Content added later (page numbers, infinite
 * scroll) is animated when a script dispatches a bubbling `motion:content`
 * event from it: `el.dispatchEvent(new CustomEvent("motion:content", { bubbles: true }))`.
 */
function initStorefront(config) {
  if (prefersReducedMotion()) return;

  const mobile = window.matchMedia(MOBILE_QUERY).matches;
  if (mobile && config.mobile === "off") return;

  const reduced = mobile && config.mobile === "reduced";
  const timing = {
    duration: config.duration,
    delay: config.delay,
    stagger: config.stagger,
    style: config.style,
    reduced,
  };
  const distance = STYLES[config.style]?.distance ?? 1;

  const pending = new Map();
  // Elements already handled, across every scan.
  const claimed = new WeakSet();
  // Cards claim their element before inner text and images are considered.
  const kinds = ["card", "section", "image", "heading", "paragraph"];

  const observer = new IntersectionObserver(
    (entries) => {
      let group = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const runs = pending.get(entry.target);
        observer.unobserve(entry.target);
        pending.delete(entry.target);
        if (!runs) continue;
        const index = group++;
        for (const run of runs) {
          run.options.index = index;
          run.play();
        }
      }
    },
    { rootMargin: "0px 0px -10% 0px", threshold: 0 },
  );

  /** Prepares every matching element inside `root` that has not been handled yet. */
  const scan = (root, { initial = false } = {}) => {
    const added = [];
    for (const kind of kinds) {
      const effect = config[kind];
      const selector = config.selectors?.[kind];
      if (!effect || effect === "none" || !selector) continue;

      let index = 0;
      for (const el of root.querySelectorAll(selector)) {
        if (claimed.has(el)) continue;
        claimed.add(el);

        if (SCROLL_EFFECTS.includes(effect)) {
          if (reduced) continue;
          const image = kind === "image";
          if (image && !clipsOverflow(frameOf(el))) continue;
          new ScrollEffect(el, effect, { distance, index: index++, image });
          continue;
        }

        if (initial && alreadyShown(el)) continue;
        // Images are watched through their frame: clip-based reveals (split,
        // circular) start fully clipped, and some browsers never report a fully
        // clipped element as visible. The frame also starts a desktop/mobile
        // image pair together, so the one hidden at this width still plays.
        const watched = kind === "image" ? (frameOf(el) ?? el) : el;
        const run = new MotionRun(el, effect, timing).prepare();
        if (!pending.has(watched)) added.push(watched);
        pending.set(watched, [...(pending.get(watched) ?? []), run]);
      }
    }
    added.forEach((el) => observer.observe(el));
  };

  scan(document, { initial: true });

  document.addEventListener("motion:content", (event) => {
    if (event.target instanceof Element) scan(event.target);
  });
}

const configNode = document.getElementById("pride-motion-config");
if (configNode) {
  try {
    initStorefront(JSON.parse(configNode.textContent));
  } catch (error) {
    console.error("[pride-motion]", error);
  } finally {
    // Removes the pre-paint gate. Prepared runs now hold their own start state.
    document.documentElement.classList.add("motion-ready");
  }
}
