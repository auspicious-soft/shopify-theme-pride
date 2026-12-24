# Skeleton Theme Agent Guide

A minimal Shopify theme moving from direct Liquid pages to sections. This
file lists the repository conventions that aren't obvious from an individual
file. The code is the source of truth.

## Non-negotiables when editing this theme

- **New storefront UI is built as sections:** each part of the Figma design
  gets its own file in `sections/`, built one at a time and only when
  requested. Page sections declare schema `presets` so merchants can add and
  reorder them. A page moves from `templates/*.liquid` to a JSON template when
  its first section is built; until then its Liquid template stays as is.
  `sections/announcement-bar.liquid`, `sections/header.liquid` and
  `sections/footer.liquid` are static: `layout/theme.liquid` renders them
  with `{% section %}`, so they have no presets (the footer seeds its menu
  columns with schema `default` blocks).
- **No Liquid-embedded assets:** no `{% stylesheet %}`, no `{% javascript %}`.
  All CSS and JavaScript live in `assets/`. Each section has its own
  stylesheet, `assets/<section-name>.css`, which the section loads with
  `stylesheet_tag`; `assets/base.css` (loaded by the layouts) holds the reset,
  layout utilities and shared styles. `product-card.css`, `quick-view.css` and their scripts
  are shared by every product grid, so `layout/theme.liquid` loads them once;
  sections never load them again (a second `<link>` applies every rule twice). There is no `critical.css`.
- **Existing Liquid templates:** templates not yet moved to JSON render page
  content from blocks, snippets, and inline markup.
- **Template-owned containers:** each `templates/*.liquid` file is the
  composition root and wraps its page content in one or more `container`
  blocks — one per vertical slice. `layout/theme.liquid` renders
  `content_for_layout` in a plain `<main>`, followed by the static footer
  section; `layout/password.liquid` (loads drawer.js and motion-settings)
  renders `content_for_layout` in a plain `<main>` for `templates/password.json`. The exception is `gift_card.liquid` (`{% layout none %}`): it
  manages its own document structure.
- **Whitespace matters:** include whitespace between an HTML tag name and a
  following Liquid delimiter (`<li {% ... %}`, not `<li{% ... %}`).
- **Translated UI only:** every user-facing string uses a literal
  `{{ 'key' | t }}` call.
- **Shopify routes for storefront URLs:** use Liquid `routes.*` for every
  storefront path; never hardcode `/cart`, `/search`, or `/collections`.

## Page structure

```
layout/theme.liquid    → {% section 'announcement-bar' %} + {% section 'header' %} + <main> content_for_layout + {% section 'footer' %}
layout/password.liquid → <main> content_for_layout
templates/*.liquid     → {% block 'container' %} → blocks / snippets / inline HTML
```

Neither layout wraps `content_for_layout` in a `container` block; each renders
it in a plain `<main>`. Every template is the composition root and
wraps its page content in one or more `container` blocks — a template may hold
any number of containers, one per vertical slice.

## The block tag

```liquid
{% block 'name', named_parameter: value %}
  Body content
{% endblock %}
```

The tag works like `{% render %}`, but renders `blocks/name.liquid`. Every
named parameter is available as a plain variable inside the block. If its name
matches a setting declared in the block's schema, it also sets
`block.settings.<id>`. A parameter with no matching schema setting is only a
variable.

For example, the container schema declares `alignment`, but not `tag`:

```liquid
{% block 'container', alignment: 'center', tag: 'div' %}
  {{ page.content }}
{% endblock %}
```

Inside the container, both `alignment` and `block.settings.alignment` return
`center`; `tag` returns `div` and does not create `block.settings.tag`. Continue
to use `block.settings.<id>` for schema-backed controls in block implementations.
`class` is an ordinary parameter with no special platform behavior.

`{% doc %}` documents parameters; it does not declare, validate, or bind them.
A parameter documented only in LiquidDoc is read as a plain variable and does
not become a schema setting. Use `{% schema %}` for merchant-editable controls.
Inline literal arrays are supported in `{% block %}` arguments;
`{% render %}` and `{% partial %}` do not accept inline literal arrays.

The content between `{% block %}` and `{% endblock %}` is available inside the
block as `{{ content }}`. Always include the closing `{% endblock %}` tag,
even when the call has no body content. The body is rendered in the caller's
scope; it cannot read the callee's settings or local assignments. Prefer body
content for display-only text and markup instead of adding `title`, `body`, or
`heading` parameters. Add parameters when the block needs data or must change
how it renders.

Executable `{% block %}` tags are allowed only in `layout/` and `templates/`.
Keep child calls in the caller-owned body, never in block or snippet
implementations. LiquidDoc examples may show block calls, but must be authored
in a layout or template when used.

## The partial tag

```liquid
{% partial 'name' %}...{% endpartial %}
```

Partials name inline regions of server-rendered HTML. JavaScript can request a
region by name and replace the matching region in the DOM. The name in the
Liquid template and the name in JavaScript must match.

No theme file uses partials yet. Import `partials` from
`@shopify/partial-rendering`. Use `refresh()` to fetch and apply regions from
the current page URL, or `fetch()` followed by `apply()` when you need control
over the request URL, method, body, or when the update appears. Fetch related
regions together so one response keeps them synchronized. Build request URLs
from the current page URL or Liquid `routes.*` to preserve locale and market
routing.

`apply()` preserves focus, text selection, form values, and scroll position.
It also preserves input, textarea, and select values when returned markup
changes them: explicitly update server-adjusted controls after applying the
partial (for example, a cart quantity corrected by inventory validation).
Cancel stale requests with an `AbortSignal`, use `aria-busy` while loading,
announce meaningful results in a live region, and restore transient DOM state
such as open disclosures. Read URL state from `window.location.search` so
shared links and browser navigation produce the same result.

The `{% partial %}` tag renders on the storefront only when
`shop.features.agentic_editor_enabled?` is on and the page is served by
StorefrontRenderer; otherwise the storefront raises `Unknown tag 'partial'`.

## Blocks

Every block must:

- Start with a `{% doc %}` header with typed params.
- Include a `{% schema %}` tag without `presets`.
- Document each named parameter that the block reads, such as `tag` or `class`.
- Document `content` in LiquidDoc and indicate whether it is required or
  optional: `@param {string} content` or `@param {string} [content]`. For
  self-contained blocks, describe that callers must leave the body empty.
- Render `{{ content }}` where caller-supplied body content belongs.
  Self-contained blocks may omit the outlet and use an empty caller body.
- Keep executable child block calls in layouts or templates.
- Keep `{{ block.shopify_attributes }}` on the root element so the theme editor
  can identify the block.

Skeleton keeps `.theme-check.yml` as a pristine
`extends: theme-check:recommended` with **zero overrides**. Fix Theme Check
errors in the Liquid instead of adding configuration exceptions.

Current blocks: `container`.

## Theme settings, tokens and motion

- `config/settings_schema.json` defines thirteen categories: Logo & favicon,
  Colors (a `color_scheme_group`), Typography, Container, Corner radius,
  Buttons, Form fields, Product cards, Product badges, Drawers, Search, Cart, Animation.
- **Header menus:** in the inline desktop menu every top-level link with sub-links is a `<details class="header-menu">`: a `.header-dropdown` (third level flies out) or, when a header `mega_menu` block names that link in `menu_item`, `snippets/header-mega-menu` (link columns plus a slider of products (image and title) or image cards). The header settings hold the trigger (hover / click), the menu color scheme and the View all switch; `assets/header.js` handles hover, one-open-at-a-time, Escape, outside clicks and editor block selection.
- **Search:** `snippets/search-drawer.liquid` (rendered once by the layout)
  reads every option from Theme settings › Search: heading, placeholder,
  popular terms, categories (collection_list), pages (menu), products
  (product_list), each with a heading and show switch, plus the live result
  tabs (show switch and label each), results per tab and the button. Live
  results come from `sections/predictive-search.liquid`.
- **Cart:** Theme settings › Cart picks drawer or page. With the drawer,
  the layout renders `snippets/cart-drawer.liquid` (not on the cart page)
  and the header bag opens it. Its content is `snippets/cart-drawer-content`,
  also served by `sections/cart-drawer.liquid` for live refreshes;
  `assets/cart-drawer.js` changes lines, saves the note, applies discount
  codes, estimates shipping (sheets inside the drawer) and loads
  `sections/cart-recommendations.liquid`. Every add to cart requests the
  `header` and `cart-drawer` sections and fires `cart:updated`.
- **Drawers:** every popup panel (menu, search, cart, quick view, filters, country and language) is a
  `<dialog class="{% render 'drawer-class' %}">` with `.drawer__header`,
  `.drawer__title`, `.drawer__close` (`data-drawer-close`), `.drawer__content` (a wrapper or form that fills the drawer), `.drawer__body`
  and `.drawer__footer` from base.css. `assets/drawer.js` (loaded by the
  layout) opens it from any `[data-drawer-open="<id>"]` (keep an `href` as
  the no-JS fallback), animates the close, handles backdrop/Escape and opens
  it when its section is selected in the editor if the dialog has
  `data-editor-open`. Quick view loads `sections/quick-view.liquid` into
  `snippets/quick-view-drawer.liquid`. Theme settings › Drawers
  sets the position (default center: a popup in the middle of the screen; or bottom, right, left, top), width, title size
  (`heading-size--{{ settings.drawer_heading_size }}`), floating gap, color
  scheme and overlay for every drawer; phones always get a bottom sheet. The menu has its own side (`drawer_menu_position`, passed to drawer-class as `position`; `inherit` uses the shared side); the menu, quick view and size guide have their own widths. A
  drawer's section holds only its own content (title text, lists, buttons),
  never a second color scheme or title size.
- **Product cards and badges:** `snippets/product-card.liquid` reads the
  Product cards theme settings directly (image height, vendor, title size,
  thumbnails, quick add; image height and thumbnails in view become
  `--product-card-ratio` and `--product-card-thumbs-visible`) and the
  Product badges settings (sale, sold out, trending and highlight badges, by
  product tag, with the `--badge-*` color tokens). Sections pass only
  `product` and `index`, never card or badge options; a section with a
  product grid keeps only its layout settings (card spacing).
- **Buttons:** `assets/base.css` owns the shared `.button` component:
  `button--primary`, `button--secondary` or `button--link`, plus
  `button--small` / `button--medium` (large is the default). Sizes come from
  the Buttons theme settings as `--button-<size>-*` tokens. A section that
  renders a button exposes `button_style` and `button_size` selects instead
  of styling its own button.
- **Shared components:** a feature that already exists in another section
  reuses its shared class from `assets/base.css` instead of new styles, and
  the section CSS adds only size and position. `.section-heading` (every
  section's main heading), `.section-header` (the heading row: title left,
  view-all/button right, bottom border), `.media-thumb` (image thumbnails in a strip:
  wash when inactive, animated 2px button-color bottom line when
  `aria-current`, `aria-pressed` or `.is-active`), `.media-toggle` (round
  play/pause button; scripts toggle `.is-paused`, icons
  `.media-toggle__pause` / `.media-toggle__play`), `.view-all--top` /
  `.view-all--bottom` with `.view-all-below-mobile` on the root (the
  `button_below_mobile` checkbox, labels `t:labels.button_below_mobile*`),
  `.swatch` (`snippets/swatch`: color/image dot right after its radio input, size `--swatch-size`), `<scroll-slider>` (`assets/scroll-slider.js`) with `.slider-nav`,
  `.slider-progress`, `.slider-arrow` for any swipe slider with arrows and
  progress (`data-drag` adds mouse dragging, `data-autoplay="<ms>"` auto-advances, `data-marquee="<px per second>"` glides non-stop in a loop with equal-width cards, a `[data-marquee-toggle]` `.media-toggle` pauses it; `[data-thumb]` buttons jump to their card and follow it), `.thumb-gallery` (`snippets/product-thumb-gallery`: product media slider with thumbnails, left from 750px, below on phones; main-product Simple layout and quick view), `.ring-badge`
  (`snippets/badge`), `.button`, `.pill-tabs` / `.pill-tabs__tab` (tab group,
  selected (`aria-selected`) or current (`aria-current="page"`) tab in the button color), `<tab-group>` (`assets/tab-group.js`: accessible tabs, buttons with `data-tab` + `aria-controls`; multi-collection, product-tabs), `.search-field` (`__input`, `__button`: search input and icon button in one box; search drawer and search page), `.quantity-stepper` (`__button`, `__input`: minus, number, plus; quick view and product page), `.search-tags` / `.search-tag` (popular search terms), `.banner-card` (`__media`, `__image`, `__box`, `__title`: padded image card with a title and button box over the bottom; Multi collection banner and the mega menu left panel; set `--banner-card-padding/radius/ratio`), `.link-dash` (hover dash before the text for every menu and collection link list: header dropdown and mega menu, menu drawer, footer menus, search drawer; on the link or its text span), `.visually-hidden` (the only screen-reader class; no per-section copies), and
  `snippets/product-card-mini` (small horizontal product card), `<custom-select class="select">` (`assets/custom-select.js`, loaded by the layout; `.select` in base.css with `select--pill` / `select--field` / `select--bare`): every storefront `<select>` is wrapped in it with a `.select__arrow` chevron (optional `.select__prefix`, `.select__display`), never a bare native select; scripts that set `.value` call `sync()`, `.pagination` + `snippets/pagination` (page numbers for a `paginate` object; links keep filters and sort), `.load-more` (infinite scroll status, spinner and no-JS next link; the host gets `data-ready`), with a `pagination_style` select (labels `t:collection_list.pagination_*`) on every paginated section, and `snippets/filter-drawer` + `filter-drawer.css` (Search & Discovery filters in a drawer: in-stock switch, price range, swatches, checkboxes). Image parallax is `<parallax-media data-strength>` (`assets/parallax.js`, with `data-motion="none"`) around a clipped media layer, driven by a `parallax` select (labels `t:labels.parallax*`: off/subtle/medium/strong). Scrollbars are styled once in base.css from the color tokens; sliders hide theirs with `scrollbar-width: none`. A new repeated pattern becomes a shared
  class here rather than a second copy.
- **Icons:** every interface icon is an `assets/icon-<name>.svg` file on one
  24px grid (`class="icon"`, no fill, round 1.5 stroke), rendered with
  `inline_asset_content`; base.css keeps the line 1.5px at every size. Never
  inline an `<svg>` or type a character (+, ×, →) as an icon. `icon-star` is
  the solid announcement bar ornament.
- **Type sizes:** Theme settings › Typography holds the px size of every
  preset: headings small / medium / large / xlarge (plus a mobile percent)
  and body text small / medium / large (body text uses medium). They become
  `--heading-size-*` and `--text-size-*`. A section heading exposes a
  `heading_size` select (labels `t:labels.heading_sizes.*`) and adds
  `heading-size--<value>`; text uses `text-size--<value>` or the
  `--text-size-*` tokens. No px font-size sliders in sections, and no
  multiples of `--font-body-size`.
- **Section headings (SEO):** the main heading renders as
  `<{{ section.settings.heading_tag }}>` from a `heading_tag` select (h1–h4,
  labels `t:labels.heading_tags.*`). Banner-style first sections default to
  h1, every other section to h2; card titles stay h3. The tag never changes
  the look: size comes from `heading_size`. Main body text gets a
  `text_size` select and `text-size--<value>`.
- **Section settings layout:** groups use the shared headers
  `t:labels.content_header` (heading, heading_size, heading_tag, text,
  text_size), `t:labels.button_header` (button_label, button_link,
  button_style, button_size, button_below_mobile), the section's own groups,
  then `t:labels.style_header` (color schemes, padding). Common settings use
  the shared `t:labels.*` labels (heading, text, button_*, color_scheme,
  button_styles/button_sizes options). Info text is one short line or
  nothing; dependent settings use `visible_if` instead of explaining. Code
  comments stay one line.
- **Card titles:** a `title_size` select (small / medium / large, labels
  `t:labels.title_sizes.*`) adds `title-size--<value>` (large body text, H4,
  small heading).
- **Corners and card spacing:** corners come from the three Corner radius
  theme settings (75% on mobile): `--radius-small` (thumbnails, images
  inside cards, small boxes), `--radius-medium` = `--card-radius` (cards),
  `--radius-large` = `--banner-radius` (banners); form controls use
  `--style-border-radius-inputs`. Theme settings › Form fields also sets `--input-height` and `--input-border-width` (fields use the scheme border color) and the keyboard focus ring: every focus style is `outline: var(--focus-width) solid var(--focus-color)` with `outline-offset: var(--focus-offset)` (`--focus-color` is set per color scheme); never hardcode a focus outline. Never hardcode a radius. A section with a card grid exposes `card_gap_x` /
  `card_gap_y` (or `card_gap`) ranges, sets `--card-gap-*` on its root and
  uses 60% of them on mobile.
- **Section spacing:** every page section has `padding_top` /
  `padding_bottom` ranges (labels `t:labels.padding_*`, info
  `t:labels.padding_info`), sets `--section-padding-top/bottom` on its root
  and adds `.section-padding` (base.css; mobile uses 60%).
- **Narrow container:** a `container_width` select (page / medium / narrow, labels
  `t:labels.container_width*`) adds `container--<value>` next to
  `block-container`; base.css narrows the content column (FAQ uses it).
- **Image loading:** the first section images load eagerly only when
  `section.index <= 2`; everything else is `loading: lazy`.
- `snippets/css-variables.liquid` turns every setting into a `:root` custom
  property. Style the storefront with those tokens (`--color-*`,
  `--font-*`, `--page-width`, `--page-margin`, `--section-spacing`,
  `--button-*`, `--motion-*`), never with hardcoded values.
- **Color schemes:** every section with a background gets a `color_scheme`
  setting and adds `color-{{ section.settings.color_scheme.id }}` to its root
  element. `css-variables` outputs each scheme as `.color-<scheme id>`, which
  re-declares the ten `--color-*` roles and sets background and text color;
  the first scheme is also `:root`. Inside a section, always use the
  `--color-*` tokens so the chosen scheme applies. The theme ships five
  Pride schemes (scheme-1 light, scheme-2 dark, scheme-3 beige, scheme-4
  taupe, scheme-5 black) in `config/settings_data.json`; keep it to these.
- **Transparent header:** `layout/theme.liquid` wraps the announcement bar
  and header in `.site-top` (`display: contents` unless transparent).
  Template-level control lives in each JSON template's first section: a
  banner-style section adds the `transparent_header` select (options
  default / on / off, labels `t:transparent_header.*`) plus
  `header_custom_scheme` / `header_color_scheme` (its own header colors),
  renders `snippets/header-overlay` on its root element and
  `snippets/header-overlay-style` before it (Hotspot banner, Page banner, Banner carousel, Sale countdown do). With `.section-padding`, base.css drops its top padding under the header; the section CSS adds `--header-offset` to its height and content. The header's settings hold
  the master switch, the homepage default and the transparent color scheme;
  `assets/base.css` combines both sides with `:has()`, without JavaScript.
  While active, the first section's root gets `--header-offset` (header
  height) and `--header-overlay: 1`, so it can drop its top padding and push
  its content below the header.
- `snippets/motion-settings.liquid` renders nothing unless the master switch
  `animations_enabled` is on. It owns the animated-element selectors (passed
  to `assets/pride-motion.js` as JSON) and a pre-paint gate that only applies
  with scripting enabled and no reduced-motion preference, with a CSS
  failsafe. Opt an element out with `data-motion="none"`; opt a custom card
  in with `data-motion-card`, and non-`<p>` text (e.g. a breadcrumb) into the
  paragraph animation with `data-motion-text`.
- `assets/pride-motion.js` is the single animation engine. It auto-inits on
  the storefront and exports `MotionRun`/`ScrollEffect` for previews. A
  script that inserts content (pagination, infinite scroll) dispatches a
  bubbling `motion:content` event from it so the new elements animate.
- `templates/page.theme-studio.liquid` (+ `snippets/studio-*`,
  `assets/theme-studio.*`) is the visual Theme Studio. It previews settings
  and never writes them; saving stays in the theme editor.

## Theme map

```
blocks/               container
sections/             announcement-bar, header, footer (static), hotspot-banner, browse-by-category, sale-countdown, multi-collection, editorial-grid, banner-carousel, featured-collection, scroll-showcase, instagram (homepage), predictive-search (no presets: live search results), cart-drawer and cart-recommendations (no presets: fetched by cart-drawer.js), page-banner (reusable page banner with breadcrumb), main-list-collections (list-collections only), main-collection (collection only: toolbar, product-card grid, pagination, filter drawer; main-collection.js swaps regions via the Section Rendering API), main-product (product only: `layout` select, showcase (default: media strip, floating `.purchase-bar`) or simple (`.thumb-gallery` beside a static `.product-info`, with quantity, express checkout and description switches), size guide drawer from its `size_guide` block; main-product.js swaps variants via the Section Rendering API and adds through `window.themeCart` from quick-view.js), product-tabs (product only: description, text and page tabs beside an image), promo-cards (wide cards over a parallax background; `pin_on_scroll` pins the section and promo-cards.js moves the cards with the page scroll, swipe slider otherwise), faq (`<details>` questions beside a contact card), image-with-text (image beside heading, text and button), text-cards (numbered cards), rich-text (large statement heading and text), media-banner (one image or looping video; media-banner.js pause button), logo-carousel (logo tiles on the shared `<scroll-slider data-marquee>` loop, pause button), contact (page.contact: `layout` select, split (contact card beside the form) or cards (form and image in one card, details as cards below), under a page-banner; `detail` blocks fall back to the store's email, phone and address), related-products (product only: recommendations fetched by related-products.js, featured-collection.css slider), recently-viewed (product only: the same slider and script; viewed product ids are kept in localStorage and fetched from the search page), quick-view (no presets: fetched by quick-view.js via the Section Rendering API; keeps the look of the main-product Simple layout), main-search (search only: search field, type tabs from Theme settings › Search (`data-collection-replace` links: main-collection.js swaps the whole section in place), then the main-collection toolbar, grid, filters and pagination; it loads main-collection.css/.js and renders `<main-collection>`), main-cart (cart only: line items beside an order summary (`summary_style` ticket or card) with the note, shipping and discount forms in `<details>`, then recommendations as theme product cards from main-cart-recommendations (no presets: fetched by cart-drawer.js); features and labels come from Theme settings › Cart; it loads cart-drawer.css/.js and renders `<cart-page>`), main-blog (blog only, under a page-banner that falls back to the blog title: tag `.pill-tabs`, a fixed featured story on page 1 (the `featured_article` pick, else the newest in the whole blog via `blogs[blog.handle]`; tags filter only the cards), then numbered `snippets/blog-card` cards in a `layout` grid or list (contents-page rows: big index, text, image); pagination numbers or infinite scroll through `<collection-list>` from main-list-collections.js, `data-focus` naming the card links), main-article (article only: centred story header (back link, tag, title, excerpt, author/date/read time), page or full-width image, a sticky rail with contents built from the story headings and a share button beside the story text (main-article.js: contents, reading progress line, share/copy link), then tags, an author card, previous/next stories, comments with the new_comment form and "More stories" as `snippets/blog-card` cards (loads main-blog.css; swipe row on phones)), main-policy (policy pages under a page-banner: last updated line, optional `highlight` key-fact cards, numbered `clause` blocks (heading + rich text; falls back to page.content) beside a sticky "On this page" rail and a help card with the store email; main-policy.js folds the contents on phones and marks the clause in view; Shopify's own /policies/ pages are styled in base.css), main-password (password only: image panel with a tilted `ribbon` marquee beside the logo, launch message (or the admin password message), countdown on `<sale-countdown>` from sale-countdown.js, email signup and the storefront password form in a drawer that main-password.js reopens after a wrong password), main-404 (404 only: message, search, quick-link menu as `.search-tag`s and two buttons beside a hanging clothing tag with an optional background image; `swing_tag` animates it unless reduced motion); new storefront UI goes here
templates/            index.json, list-collections.json, collection.json, product.json, search.json, cart.json, 404.json, password.json, blog.json, article.json, page.contact.json, page.faq.json, page.about.json, page.shipping-policy.json, page.refund-policy.json, page.terms-of-service.json, page.privacy-policy.json (sections); other *.liquid page structure (JSON once a page has sections), incl. page.theme-studio
layout/               theme.liquid document shell: announcement-bar + header sections + <main> + footer section
snippets/             css-variables, motion-settings,
                      badge (shared ring badge; .ring-badge in base.css), meta-tags, product-card (shared; product-card.css + .js, quick-view.css + .js), announcement-content, header-localization (country/language button) and localization-drawer (its popup, boarding-pass or postcard layout; header-localization.css), header-account (Shopify `<shopify-account>` sign-in popup, themed in header.css and, inside its shadow root, account-popup.css), header-overlay and header-overlay-style (banner sections), header-mega-menu (header), collection-list-card, collection-list-grid and collection-list-results (main-list-collections), filter-drawer and pagination (main-collection, main-search; shared), search-result-card (main-search: article and page results), instagram-photo (instagram), swatch (main-product, quick-view), product-thumb-gallery (main-product, quick-view), size-guide-drawer (main-product), drawer-class (drawer dialog classes), search-drawer, cart-drawer and quick-view-drawer (layout), cart-drawer-content (`[data-cart-content]`), product-card-mini (search, cart), blog-card (main-blog, main-article), product-slider (related-products, recently-viewed), studio-* (Theme Studio panels)
assets/               base.css + one CSS file per section, JavaScript (custom-select.js (shared <custom-select>), pride-motion.js, theme-studio.js, announcement-bar.js, header.js, hotspot-banner.js, sale-countdown.js, tab-group.js (shared <tab-group>), product-card.js, quick-view.js, editorial-grid.js, banner-carousel.js, scroll-slider.js (shared <scroll-slider>, loaded by the layout), drawer.js (shared drawers), parallax.js (shared <parallax-media>), search-drawer.js, cart-drawer.js (`<cart-drawer>` and `<cart-page>`; `data-section` names the section it re-renders), main-cart.css, main-404.css, main-password.css/.js, main-blog.css, main-article.css/.js, main-policy.css/.js, main-collection.js (also <price-range>; shared by main-search), main-search.css, instagram.css, main-product.css/.js, related-products.js, promo-cards.js, scroll-showcase.js, media-banner.js), static assets
```
