(() => {
  "use strict";

  const desktop = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const scroller = document.scrollingElement;
  if (!scroller) return;

  const duration = 270;
  const nativeTargets = "[data-rail], [data-deck-surface], #audio-dock, dialog, iframe, audio, video, input, select, textarea, [contenteditable]";
  const overflowModes = /^(auto|scroll|overlay)$/;
  let frame = 0;
  let glide;
  let nativeUntil = location.hash ? performance.now() + 600 : 0;

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    glide = null;
  }

  function yieldToNative(milliseconds) {
    stop();
    nativeUntil = Math.max(nativeUntil, performance.now() + milliseconds);
  }

  function wheelStep(event) {
    const mode = event.deltaMode;
    const delta = event.deltaY;
    const magnitude = Math.abs(delta);
    if (!Number.isInteger(delta) || !magnitude || event.deltaX || event.deltaZ || event.momentum) return 0;

    // WheelEvent does not expose the hardware type. Ambiguous pixel input stays native.
    if (mode === WheelEvent.DOM_DELTA_LINE) {
      return magnitude <= 12 ? delta * (Number.parseFloat(getComputedStyle(scroller).lineHeight) || 24) : 0;
    }
    if (mode !== WheelEvent.DOM_DELTA_PIXEL || magnitude > 480) return 0;

    const ratio = window.devicePixelRatio || 1;
    const legacy = Math.abs(event.wheelDeltaY || 0);
    const pixelDetent = (scale) => {
      const ticks = legacy * scale / 120;
      const wholeTicks = Math.round(ticks);
      if (wholeTicks < 1 || Math.abs(wholeTicks - ticks) > .0125) return false;
      const pixelsPerTick = magnitude * scale / wholeTicks;
      return Math.abs(pixelsPerTick - 100) <= 1 || Math.abs(pixelsPerTick - 120) <= 1;
    };
    return pixelDetent(1) || pixelDetent(ratio) ? delta : 0;
  }

  function isNestedScroll(event) {
    for (const node of event.composedPath()) {
      if (node === scroller || node === document.body) break;
      if (!(node instanceof Element)) continue;
      if (node.matches(nativeTargets)) return true;

      const taller = node.scrollHeight > node.clientHeight + 1;
      const wider = node.scrollWidth > node.clientWidth + 1;
      if (!taller && !wider) continue;
      const style = getComputedStyle(node);
      if ((taller && overflowModes.test(style.overflowY)) || (wider && overflowModes.test(style.overflowX))) return true;
    }
    return false;
  }

  function draw(time) {
    frame = 0;
    if (!desktop.matches || document.hidden || Math.abs(window.scrollY - glide.written) > 2) {
      yieldToNative(160);
      return;
    }

    const progress = Math.min(1, Math.max(0, (time - glide.started) / duration));
    const eased = 1 - Math.pow(1 - progress, 3);
    window.scrollTo({ top: glide.from + (glide.target - glide.from) * eased, left: window.scrollX, behavior: "instant" });
    glide.written = window.scrollY;
    if (progress < 1) frame = requestAnimationFrame(draw);
    else glide = null;
  }

  function onWheel(event) {
    if (!event.isTrusted || !desktop.matches) return;
    const now = performance.now();
    const step = wheelStep(event);
    const zoomed = Math.abs((window.visualViewport?.scale ?? 1) - 1) > .01;
    if (!step || !event.cancelable || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.buttons || event.sourceCapabilities?.firesTouchEvents || zoomed) {
      yieldToNative(160);
      return;
    }
    if (now < nativeUntil) return;
    if (document.querySelector("dialog[open]") || isNestedScroll(event)) {
      yieldToNative(160);
      return;
    }

    const y = window.scrollY;
    if (glide && Math.abs(y - glide.written) > 2) {
      yieldToNative(160);
      return;
    }

    const sameDirection = glide && Math.sign(glide.target - y) === Math.sign(step);
    const limit = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const startingTarget = sameDirection ? glide.target : y;
    const target = Math.min(limit, Math.max(0, startingTarget + step));
    if (Math.abs(startingTarget - target) < 1 || Math.abs(y - target) > Math.max(480, scroller.clientHeight * .8)) {
      yieldToNative(160);
      return;
    }

    event.preventDefault();
    glide = { from: y, target, written: y, started: now };
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function updateMode() {
    if (desktop.matches) window.addEventListener("wheel", onWheel, { passive: false });
    else {
      window.removeEventListener("wheel", onWheel);
      stop();
    }
  }

  window.addEventListener("pointerdown", () => yieldToNative(240), { passive: true, capture: true });
  window.addEventListener("keydown", () => yieldToNative(180), { capture: true });
  window.addEventListener("focusin", () => yieldToNative(120));
  window.addEventListener("resize", () => yieldToNative(220));
  window.visualViewport?.addEventListener("resize", () => yieldToNative(220));
  window.addEventListener("blur", stop);
  window.addEventListener("hashchange", () => yieldToNative(540));
  window.addEventListener("popstate", () => yieldToNative(540));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted || location.hash) yieldToNative(540);
  });
  document.addEventListener("visibilitychange", stop);
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element && event.target.closest("a[href]");
    if (link?.hash && link.origin === location.origin && link.pathname === location.pathname && link.search === location.search) {
      yieldToNative(540);
    }
  }, { capture: true, passive: true });
  desktop.addEventListener?.("change", updateMode);
  updateMode();
})();
