(() => {
  "use strict";

  const field = document.querySelector(".dark-field");
  const canFollow = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  if (!field || !window.CSS?.supports("mask-image", "radial-gradient(black, transparent)")) return;

  let pointer;
  let frame = 0;

  function placeLight() {
    frame = 0;
    if (!pointer || !canFollow.matches) return;
    const bounds = field.getBoundingClientRect();
    const [x, y] = pointer;
    if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) {
      field.classList.remove("has-field-pointer");
      return;
    }
    field.style.setProperty("--dots-x", x - bounds.left + "px");
    field.style.setProperty("--dots-y", y - bounds.top + "px");
    field.classList.add("has-field-pointer");
  }

  function requestLight() {
    if (!frame && canFollow.matches) frame = requestAnimationFrame(placeLight);
  }

  function clearLight() {
    pointer = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    field.classList.remove("has-field-pointer");
  }

  field.addEventListener("pointermove", (event) => {
    if (!canFollow.matches || event.pointerType !== "mouse") return;
    pointer = [event.clientX, event.clientY];
    requestLight();
  }, { passive: true });
  field.addEventListener("pointerleave", clearLight, { passive: true });
  window.addEventListener("scroll", () => {
    if (pointer) requestLight();
  }, { passive: true });
  window.addEventListener("blur", clearLight);
  canFollow.addEventListener?.("change", clearLight);
})();
