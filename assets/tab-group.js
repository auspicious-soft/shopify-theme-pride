/** <tab-group>: shared tabs (ARIA tabs pattern). Buttons get data-tab and aria-controls="<panel id>". */

class TabGroup extends HTMLElement {
  connectedCallback() {
    this.tabs = [...this.querySelectorAll("[data-tab]")];
    if (this.tabs.length < 2) return;

    this.controller = new AbortController();
    const { signal } = this.controller;

    for (const tab of this.tabs) {
      tab.addEventListener("click", () => this.select(tab), { signal });
      tab.addEventListener("keydown", (event) => this.onKeydown(event, tab), { signal });
    }

    // Theme editor: open the tab of the selected block.
    document.addEventListener(
      "shopify:block:select",
      (event) => {
        const tab = this.tabs.find((item) => item === event.target);
        if (tab) this.select(tab);
      },
      { signal },
    );
  }

  disconnectedCallback() {
    this.controller?.abort();
  }

  select(tab, focus = false) {
    for (const item of this.tabs) {
      const selected = item === tab;
      item.setAttribute("aria-selected", String(selected));
      item.tabIndex = selected ? 0 : -1;
      const panel = this.querySelector(`#${CSS.escape(item.getAttribute("aria-controls"))}`);
      if (panel) panel.hidden = !selected;
    }
    if (focus) tab.focus();
  }

  onKeydown(event, tab) {
    const index = this.tabs.indexOf(tab);
    const last = this.tabs.length - 1;
    const targets = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    this.select(this.tabs[targets[event.key]], true);
  }
}

if (!customElements.get("tab-group")) customElements.define("tab-group", TabGroup);
