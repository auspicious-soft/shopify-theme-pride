/** Password page: reopens the password drawer after a wrong password (drawer.js handles the click). */
const drawer = document.querySelector("dialog.drawer[data-open-on-load]");
if (drawer) {
  const open = () => document.querySelector(`[data-drawer-open="${drawer.id}"]`)?.click();
  if (document.readyState === "complete") open();
  else window.addEventListener("load", open, { once: true });
}
