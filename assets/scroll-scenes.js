(() => {
  "use strict";

  if (!window.CSS?.supports("translate", "0 1px") || !CSS.supports("height", "100dvh")) return;

  const root = document.documentElement;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const vinyl = document.querySelector("#vinyl");
  const recordStage = vinyl?.querySelector(".vinyl__pin");
  const about = document.querySelector("#about");
  const paper = about?.querySelector(".about__paper");
  const scenes = [...document.querySelectorAll("[data-scroll-enter], [data-scroll-pass], [data-scroll-leave]")].map((element) => ({
    element,
    enter: element.hasAttribute("data-scroll-enter"),
    pass: element.hasAttribute("data-scroll-pass"),
    leave: element.hasAttribute("data-scroll-leave")
  }));
  const showProgress = !!document.querySelector("[data-scroll-progress]");
  const clamp = (number) => Math.max(0, Math.min(1, number));
  const ease = (number) => number * number * (3 - 2 * number);
  const phase = (number, from, to) => ease(clamp((number - from) / (to - from)));
  let geometry;
  let animationFrame = 0;

  function write(element, property, number) {
    const value = number.toFixed(4);
    if (element.style.getPropertyValue(property) !== value) element.style.setProperty(property, value);
  }

  function measure(position) {
    const viewport = Math.max(1, innerHeight);
    const maximum = Math.max(0, root.scrollHeight - viewport);
    const pageTop = (element) => element.getBoundingClientRect().top + position;
    const record = recordStage && {
      top: pageTop(vinyl),
      distance: Math.max(1, vinyl.offsetHeight - recordStage.offsetHeight)
    };
    const biography = paper && {
      top: pageTop(about),
      distance: Math.max(1, paper.getBoundingClientRect().top - about.getBoundingClientRect().top - viewport)
    };

    return {
      viewport, maximum, record, biography,
      scenes: scenes.map((scene) => {
        const bounds = scene.element.getBoundingClientRect();
        const top = bounds.top + position;
        const enterStart = top - viewport * .97;
        const enterEnd = Math.min(maximum, top - viewport * .45);
        return {
          ...scene,
          top,
          enterStart,
          enterDistance: Math.max(1, enterEnd - enterStart),
          passDistance: bounds.height + viewport,
          leaveDistance: Math.max(1, Math.min(bounds.height * .83, viewport * .68))
        };
      })
    };
  }

  function render() {
    animationFrame = 0;
    if (motion.matches) return;
    const position = scrollY;
    if (!geometry) geometry = measure(position);
    const { record, biography, viewport, maximum } = geometry;

    if (record) {
      const passage = clamp((position - record.top) / record.distance);
      write(vinyl, "--vinyl-progress", passage);
      write(vinyl, "--vinyl-arrival", phase(position, record.top - viewport * .62, record.top));
      write(vinyl, "--disc-pull", phase(passage, 0, .49));
      write(vinyl, "--disc-seat", phase(passage, .37, .87));
      write(vinyl, "--sleeve-in", phase(passage, .25, .79));
      write(vinyl, "--record-exit", phase(passage, .79, 1));
    }
    if (biography) write(about, "--bio-progress", ease(clamp((position - biography.top) / biography.distance)));
    if (showProgress) write(root, "--scroll-progress", maximum ? clamp(position / maximum) : 0);

    for (const scene of geometry.scenes) {
      const { element, top, enterStart, enterDistance, passDistance, leaveDistance } = scene;
      if (scene.enter) write(element, "--scroll-enter", maximum ? ease(clamp((position - enterStart) / enterDistance)) : 1);
      if (scene.pass) write(element, "--scroll-pass", maximum ? clamp((position - top + viewport) / passDistance) : .5);
      if (scene.leave) write(element, "--scroll-leave", maximum ? ease(clamp((position - top) / leaveDistance)) : 0);
    }
  }

  function requestFrame() {
    if (!animationFrame && !motion.matches) animationFrame = requestAnimationFrame(render);
  }

  function invalidate() {
    geometry = null;
    requestFrame();
  }

  function applyPreference() {
    root.toggleAttribute("data-scroll-origin", !motion.matches);
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    geometry = null;
    if (!motion.matches) render();
  }

  window.addEventListener("scroll", requestFrame, { passive: true });
  window.addEventListener("resize", invalidate, { passive: true });
  window.addEventListener("pageshow", invalidate);
  motion.addEventListener?.("change", applyPreference);
  document.fonts?.ready.then(invalidate);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(invalidate);
    const observed = new Set([root, vinyl, recordStage, about, paper, ...scenes.map(({ element }) => element)]);
    observed.forEach((element) => {
      if (element) observer.observe(element);
    });
  }
  applyPreference();
})();
