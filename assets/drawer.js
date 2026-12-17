/** Drawers (.drawer dialogs): openers, animated close, backdrop, Escape, theme editor. */

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const openers = new WeakMap();

export function openDrawer(drawer, opener) {
  if (!drawer || drawer.open) return;
  drawer.classList.remove("is-closing");
  drawer.showModal();
  if (opener) {
    openers.set(drawer, opener);
    opener.setAttribute("aria-expanded", "true");
  }
  drawer.dispatchEvent(new CustomEvent("drawer:open", { bubbles: true }));
}

export function closeDrawer(drawer) {
  if (!drawer?.open || drawer.classList.contains("is-closing")) return;
  let timer;
  const finish = (event) => {
    if (event && event.target !== drawer) return;
    clearTimeout(timer);
    drawer.removeEventListener("animationend", finish);
    drawer.classList.remove("is-closing");
    drawer.close();
  };
  drawer.classList.add("is-closing");
  if (reducedMotion.matches || getComputedStyle(drawer).animationName !== "drawer-out") {
    finish();
    return;
  }
  drawer.addEventListener("animationend", finish);
  timer = setTimeout(finish, 800);
}

const drawerFor = (id) => {
  const element = id && document.getElementById(id);
  return element?.matches("dialog.drawer") ? element : null;
};

document.addEventListener("click", (event) => {
  const opener = event.target.closest?.("[data-drawer-open]");
  if (opener) {
    const drawer = drawerFor(opener.dataset.drawerOpen);
    if (drawer) {
      event.preventDefault();
      openDrawer(drawer, opener);
    }
    return;
  }

  const closer = event.target.closest?.("[data-drawer-close]");
  if (closer) {
    event.preventDefault();
    closeDrawer(closer.closest("dialog.drawer"));
    return;
  }

  // Backdrop: a click on the dialog itself, outside its box.
  const drawer = event.target;
  if (drawer instanceof HTMLDialogElement && drawer.matches(".drawer[open]")) {
    const box = drawer.getBoundingClientRect();
    const inside =
      event.clientX >= box.left && event.clientX <= box.right &&
      event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) closeDrawer(drawer);
  }
});

// Escape: animate instead of closing at once. cancel and close don't bubble.
document.addEventListener(
  "cancel",
  (event) => {
    if (!event.target.matches?.("dialog.drawer")) return;
    event.preventDefault();
    closeDrawer(event.target);
  },
  true,
);

document.addEventListener(
  "close",
  (event) => {
    const drawer = event.target;
    if (!drawer.matches?.("dialog.drawer")) return;
    openers.get(drawer)?.setAttribute("aria-expanded", "false");
    drawer.dispatchEvent(new CustomEvent("drawer:close", { bubbles: true }));
  },
  true,
);

// Theme editor: selecting a section opens its drawer when it opts in with data-editor-open.
document.addEventListener("shopify:section:select", (event) => {
  openDrawer(event.target.querySelector?.("dialog.drawer[data-editor-open]"));
});
document.addEventListener("shopify:section:deselect", (event) => {
  closeDrawer(event.target.querySelector?.("dialog.drawer[data-editor-open]"));
});

// Theme editor: a drawer left open stays open after the preview reloads.
if (window.Shopify?.designMode) {
  const KEY = "theme-drawer-open";
  document.addEventListener("drawer:open", (event) => sessionStorage.setItem(KEY, event.target.id));
  document.addEventListener("drawer:close", () => sessionStorage.removeItem(KEY));
  const reopen = () => openDrawer(drawerFor(sessionStorage.getItem(KEY)));
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", reopen);
  else reopen();
}

window.themeDrawer = { open: openDrawer, close: closeDrawer };
