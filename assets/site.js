(() => {
  "use strict";

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const plainClick = (event) => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  const wrap = (index, length) => (index + length) % length;
  const scrollStyle = () => motion.matches ? "instant" : "smooth";
  document.documentElement.classList.add("enhanced");

  function setupMenu() {
    const menu = document.querySelector("#site-menu");
    const trigger = document.querySelector("[data-menu-toggle]");
    if (typeof menu.showModal !== "function") return;
    const close = menu.querySelector("[data-menu-close]");
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", menu.id);
    trigger.setAttribute("aria-expanded", "false");

    trigger.addEventListener("click", (event) => {
      if (!plainClick(event)) return;
      event.preventDefault();
      menu.showModal();
      trigger.setAttribute("aria-expanded", "true");
      close.focus();
    });
    close.addEventListener("click", () => menu.close());
    menu.addEventListener("click", (event) => {
      if (event.target === menu) menu.close();
    });
    menu.addEventListener("close", () => trigger.setAttribute("aria-expanded", "false"));
    menu.querySelectorAll("a[href^='#']").forEach((link) => {
      link.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        const destination = document.querySelector(link.getAttribute("href"));
        menu.close();
        destination.tabIndex = -1;
        destination.focus({ preventScroll: true });
      });
    });
  }

  function setupSlider(frame) {
    const rail = frame.querySelector("[data-rail]");
    const previous = frame.querySelector("[data-slider-prev]");
    const next = frame.querySelector("[data-slider-next]");
    const items = [...rail.children];
    let pointer;
    let suppressClickUntil = 0;
    let updatePending = false;

    function updateControls() {
      updatePending = false;
      const end = rail.scrollWidth - rail.clientWidth;
      previous.disabled = rail.scrollLeft <= 2;
      next.disabled = rail.scrollLeft >= end - 2;
    }

    function onScroll() {
      if (updatePending) return;
      updatePending = true;
      requestAnimationFrame(updateControls);
    }

    function slide(direction) {
      const offset = items[1].offsetLeft - items[0].offsetLeft;
      const restingIndex = Math.round(rail.scrollLeft / offset);
      rail.scrollTo({ left: (restingIndex + direction) * offset, behavior: scrollStyle() });
    }

    previous.addEventListener("click", () => slide(-1));
    next.addEventListener("click", () => slide(1));
    rail.addEventListener("scroll", onScroll, { passive: true });
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(onScroll).observe(rail);
    } else {
      window.addEventListener("resize", onScroll);
    }
    rail.addEventListener("dragstart", (event) => event.preventDefault());
    rail.addEventListener("pointerdown", (event) => {
      suppressClickUntil = 0;
      if (event.pointerType !== "mouse" || !event.isPrimary || !plainClick(event) || rail.scrollWidth <= rail.clientWidth) return;
      pointer = {
        id: event.pointerId,
        startX: event.clientX,
        startScroll: rail.scrollLeft,
        lastX: event.clientX,
        lastAt: event.timeStamp,
        velocity: 0,
        dragged: false,
      };
    });
    rail.addEventListener("pointermove", (event) => {
      if (!pointer || pointer.id !== event.pointerId) return;
      const distance = pointer.startX - event.clientX;
      if (!pointer.dragged) {
        if (Math.abs(distance) <= 8) return;
        pointer.dragged = true;
        pointer.startScroll = rail.scrollLeft;
        rail.setPointerCapture(event.pointerId);
        rail.classList.add("is-dragging");
      }
      const elapsed = event.timeStamp - pointer.lastAt;
      if (elapsed > 0) {
        const sample = (pointer.lastX - event.clientX) / elapsed;
        pointer.velocity = pointer.velocity * .35 + sample * .65;
      }
      pointer.lastX = event.clientX;
      pointer.lastAt = event.timeStamp;
      rail.scrollLeft = pointer.startScroll + distance;
    });
    function finishDrag(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const drag = pointer;
      pointer = null;
      if (!drag.dragged) return;
      suppressClickUntil = event.timeStamp + 250;
      const offset = items[1].offsetLeft - items[0].offsetLeft;
      const end = rail.scrollWidth - rail.clientWidth;
      const recent = event.timeStamp - drag.lastAt < 100;
      const coastLimit = Math.min(180, offset * .7);
      const coast = !motion.matches && recent ? Math.max(-coastLimit, Math.min(coastLimit, drag.velocity * 120)) : 0;
      const projected = Math.max(0, Math.min(end, rail.scrollLeft + coast));
      const step = Math.min(end, Math.round(projected / offset) * offset);
      const target = end - projected < Math.abs(step - projected) ? end : step;
      rail.classList.remove("is-dragging");
      if (event.type === "pointerup") rail.scrollTo({ left: target, behavior: scrollStyle() });
    }
    rail.addEventListener("pointerup", finishDrag);
    rail.addEventListener("pointercancel", finishDrag);
    rail.addEventListener("lostpointercapture", finishDrag);
    rail.addEventListener("pointerleave", (event) => {
      if (pointer && !pointer.dragged) finishDrag(event);
    });
    rail.addEventListener("click", (event) => {
      if (suppressClickUntil && event.timeStamp <= suppressClickUntil && event.detail > 0 && plainClick(event)) {
        suppressClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    updateControls();
  }

  function setupReleaseDeck() {
    const deck = document.querySelector("[data-deck]");
    const covers = [...deck.querySelectorAll("[data-cover]")];
    const links = covers.map((cover) => cover.querySelector("a"));
    const label = deck.querySelector("[data-deck-name]");
    const description = deck.querySelector("[data-deck-caption]");
    const listen = deck.querySelector("[data-deck-link]");
    const storeLink = deck.querySelector("[data-deck-store]");
    const stage = deck.querySelector("[data-deck-surface]");
    const wheel = deck.querySelector("[data-deck-wheel]");
    const half = Math.floor(covers.length / 2);
    const detent = 360 / covers.length;
    let turn = 0;
    let selected = -1;
    let drag;
    let ignoreClickUntil = 0;

    function show(nextTurn) {
      turn = nextTurn;
      deck.style.setProperty("--wheel-turn", `${turn * detent}deg`);
      const index = wrap(turn % covers.length, covers.length);
      if (index === selected) return;

      selected = index;
      covers.forEach((cover, position) => {
        const offset = wrap(position - selected + half, covers.length) - half;
        const previous = Number(cover.style.getPropertyValue("--offset"));
        cover.classList.toggle("is-wrapping", Math.abs(previous - offset) > half);
        cover.style.setProperty("--offset", offset);
        if (offset === 0) links[position].setAttribute("aria-current", "true");
        else links[position].removeAttribute("aria-current");
      });
      const current = links[selected];
      label.textContent = current.dataset.releaseName;
      description.textContent = current.dataset.releaseMeta;
      listen.href = current.href;
      listen.dataset.media = current.dataset.media;
      listen.dataset.mediaTitle = current.dataset.releaseName;
      storeLink.href = current.href;
      storeLink.textContent = "Open on " + current.dataset.releasePlatform;
    }

    function select(index) {
      const distance = wrap(index - selected + half, covers.length) - half;
      show(turn + distance);
    }

    function angle(x, y) {
      return Math.atan2(y, x) * 180 / Math.PI;
    }

    function startDrag(event) {
      if (!event.isPrimary) return;
      ignoreClickUntil = 0;
      if (!plainClick(event)) return;

      const wheelBox = wheel.contains(event.target) ? wheel.getBoundingClientRect() : null;
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        startTurn: turn,
        stepWidth: Math.min(114, Math.max(72, stage.clientWidth * .14)),
        rotation: 0,
        active: false,
      };
      if (wheelBox) {
        const centerX = wheelBox.left + wheelBox.width / 2;
        const centerY = wheelBox.top + wheelBox.height / 2;
        const relativeX = drag.x - centerX;
        const relativeY = drag.y - centerY;
        if (Math.hypot(relativeX, relativeY) > wheelBox.width * .22) {
          drag.circle = { centerX, centerY, relativeX, relativeY, lastAngle: angle(relativeX, relativeY), deadZone: wheelBox.width * .15 };
        }
      }
    }

    function beginDrag(event, xOffset, yOffset) {
      if (Math.hypot(xOffset, yOffset) < 8) return false;

      const circle = drag.circle;
      if (circle) {
        const tangential = Math.abs(circle.relativeX * yOffset - circle.relativeY * xOffset);
        const radial = Math.abs(circle.relativeX * xOffset + circle.relativeY * yOffset);
        if (tangential < radial) drag.circle = null;
      }
      if (Math.abs(yOffset) >= Math.abs(xOffset) && (event.pointerType === "touch" || !drag.circle)) {
        drag = null;
        return false;
      }

      stage.setPointerCapture(event.pointerId);
      drag.active = true;
      deck.classList.add("is-dragging");
      return true;
    }

    function followDrag(event) {
      if (!drag || drag.id !== event.pointerId) return;
      const xOffset = event.clientX - drag.x;
      const yOffset = event.clientY - drag.y;
      if (!drag.active && !beginDrag(event, xOffset, yOffset)) return;

      if (drag.circle) {
        const { centerX, centerY, lastAngle, deadZone } = drag.circle;
        const x = event.clientX - centerX;
        const y = event.clientY - centerY;
        const nextAngle = angle(x, y);
        const outsideSpindle = Math.hypot(x, y) > deadZone;
        if (outsideSpindle && lastAngle !== null) {
          drag.rotation += (nextAngle - lastAngle + 540) % 360 - 180;
        }
        drag.circle.lastAngle = outsideSpindle ? nextAngle : null;
      } else {
        drag.rotation = -xOffset / drag.stepWidth * detent;
      }

      const travel = drag.rotation / detent;
      const steps = Math.round(travel);
      const nextTurn = drag.startTurn + steps;
      if (nextTurn !== turn) show(nextTurn);
      if (!motion.matches) {
        deck.style.setProperty("--wheel-turn", `${drag.startTurn * detent + drag.rotation}deg`);
        deck.style.setProperty("--wheel-travel", travel - steps);
      }
    }

    function finishDrag(event) {
      if (!drag || drag.id !== event.pointerId) return;
      if (drag.active) {
        const completed = event.type === "pointerup";
        if (completed) {
          followDrag(event);
          ignoreClickUntil = performance.now() + 650;
        }
        deck.classList.remove("is-dragging");
        deck.style.removeProperty("--wheel-travel");
        show(completed ? turn : drag.startTurn);
      }
      drag = null;
    }

    deck.querySelector("[data-deck-prev]").addEventListener("click", () => show(turn - 1));
    deck.querySelector("[data-deck-next]").addEventListener("click", () => show(turn + 1));
    wheel.addEventListener("click", () => show(turn + 1));
    links.forEach((link, index) => {
      link.addEventListener("click", (event) => {
        if (!plainClick(event) || index === selected) return;
        event.preventDefault();
        select(index);
      });
      link.addEventListener("focus", () => {
        if (link.matches(":focus-visible") && index !== selected) select(index);
      });
    });
    deck.addEventListener("keydown", (event) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        show(turn + (event.key === "ArrowLeft" ? -1 : 1));
        if (links.includes(event.target)) links[selected].focus({ preventScroll: true });
      } else if (event.target === wheel && (event.key === "Home" || event.key === "End")) {
        event.preventDefault();
        select(event.key === "Home" ? 0 : covers.length - 1);
      }
    });
    stage.addEventListener("pointerdown", startDrag);
    stage.addEventListener("pointermove", followDrag);
    stage.addEventListener("pointerup", finishDrag);
    stage.addEventListener("pointercancel", finishDrag);
    stage.addEventListener("lostpointercapture", (event) => {
      if (event.target === stage) finishDrag(event);
    });
    stage.addEventListener("pointerleave", (event) => {
      if (drag && !drag.active && drag.id === event.pointerId) drag = null;
    });
    stage.addEventListener("dragstart", (event) => event.preventDefault());
    stage.addEventListener("click", (event) => {
      if (event.detail === 0 || performance.now() >= ignoreClickUntil) return;
      event.preventDefault();
      event.stopPropagation();
      ignoreClickUntil = 0;
    }, true);
    motion.addEventListener?.("change", () => {
      if (motion.matches) deck.style.removeProperty("--wheel-travel");
    });
    wheel.hidden = false;
    show(0);
  }

  function setupPhotoViewer() {
    const viewer = document.querySelector(".photo-viewer");
    if (typeof viewer.showModal !== "function") return;
    const links = [...document.querySelectorAll("[data-gallery]")];
    const image = viewer.querySelector("[data-photo-image]");
    const caption = viewer.querySelector("#photo-title");
    const close = viewer.querySelector("[data-photo-close]");
    let current = 0;
    let opener;
    let swipe;

    function show(index) {
      current = wrap(index, links.length);
      image.src = links[current].href;
      image.alt = links[current].querySelector("img").alt;
      caption.textContent = links[current].querySelector("span").textContent;
    }
    links.forEach((link, index) => {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        opener = link;
        show(index);
        viewer.showModal();
        close.focus();
      });
    });
    viewer.querySelector("[data-photo-prev]").addEventListener("click", () => show(current - 1));
    viewer.querySelector("[data-photo-next]").addEventListener("click", () => show(current + 1));
    close.addEventListener("click", () => viewer.close());

    function resetSwipe() {
      swipe = null;
      viewer.classList.remove("is-swiping");
      viewer.style.removeProperty("--portrait-swipe");
    }

    function horizontalSwipe(event, threshold) {
      const distance = event.clientX - swipe.x;
      const vertical = event.clientY - swipe.y;
      return Math.abs(distance) >= threshold && Math.abs(distance) > Math.abs(vertical) * 1.25 ? distance : 0;
    }

    image.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.pointerType !== "touch") return;
      swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
      image.setPointerCapture(event.pointerId);
    });
    image.addEventListener("pointermove", (event) => {
      if (!swipe || swipe.id !== event.pointerId || motion.matches) return;
      const distance = horizontalSwipe(event, 10);
      viewer.classList.add("is-swiping");
      viewer.style.setProperty("--portrait-swipe", Math.max(-24, Math.min(24, distance * .18)) + "px");
    });
    function finishSwipe(event) {
      if (!swipe || swipe.id !== event.pointerId) return;
      const distance = event.type === "pointerup" ? horizontalSwipe(event, 40) : 0;
      if (distance) show(current + (distance < 0 ? 1 : -1));
      resetSwipe();
    }
    image.addEventListener("pointerup", finishSwipe);
    image.addEventListener("pointercancel", finishSwipe);
    image.addEventListener("lostpointercapture", finishSwipe);

    viewer.addEventListener("close", () => {
      resetSwipe();
      opener?.focus({ preventScroll: true });
    });
    viewer.addEventListener("click", (event) => {
      if (event.target === viewer) viewer.close();
    });
    viewer.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      show(current + (event.key === "ArrowLeft" ? -1 : 1));
    });
  }



  function setupMedia() {
    const dialog = document.getElementById("media-dialog");
    if (typeof dialog?.showModal !== "function") return;

    const heading = dialog.querySelector("#media-title");
    const host = dialog.querySelector("[data-media-frame]");
    const external = dialog.querySelector("[data-media-out]");
    const close = dialog.querySelector("[data-media-close]");
    document.querySelectorAll("a[data-media]").forEach((link) => link.setAttribute("aria-haspopup", "dialog"));

    document.addEventListener("click", (event) => {
      if (event.defaultPrevented || !plainClick(event) || dialog.open || !(event.target instanceof Element)) return;
      const link = event.target.closest("a[data-media]");
      if (!link) return;
      const source = new URL(link.href);
      const videoId = source.searchParams.get("v");
      const spotifyPath = source.pathname.match(/^\/(track|album)\/([A-Za-z0-9]{22})\/?$/);
      let embed;
      let platform;
      if (source.hostname === "www.youtube.com" && /^[\w-]{11}$/.test(videoId || "")) {
        embed = "https://www.youtube-nocookie.com/embed/" + videoId + "?playsinline=1";
        platform = "YouTube";
      } else if (source.hostname === "open.spotify.com" && spotifyPath) {
        embed = "https://open.spotify.com/embed/" + spotifyPath[1] + "/" + spotifyPath[2] + "?theme=0";
        platform = "Spotify";
      } else {
        return;
      }
      event.preventDefault();

      heading.textContent = link.dataset.mediaTitle;
      dialog.dataset.platform = platform;
      external.href = link.href;
      external.textContent = "Open on " + platform;
      const iframe = document.createElement("iframe");
      iframe.src = embed;
      iframe.title = platform + " player for " + heading.textContent;
      iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      host.replaceChildren(iframe);
      dialog.showModal();
      close.focus();
    });

    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const bounds = dialog.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
      }
    });
    dialog.addEventListener("close", () => host.replaceChildren());
  }

  setupMenu();
  document.querySelectorAll("[data-slider]").forEach(setupSlider);
  setupReleaseDeck();
  setupPhotoViewer();
  setupMedia();
})();