/* Shopify dropshipping page: mouse parallax, card tilt and scroll-linked depth.
   Decoration only. Skipped for reduced motion; tilt only on mouse-like pointers. */
(function () {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var hero = document.querySelector(".ai-service-hero");
  var stage = document.querySelector("[data-ds-stage]");

  // Hero: the three store frames follow the mouse at different depths.
  if (hero && stage && finePointer) {
    var frame = 0;
    hero.addEventListener("pointermove", function (event) {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(function () {
        var box = hero.getBoundingClientRect();
        stage.style.setProperty("--px", ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
        stage.style.setProperty("--py", ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
      });
    });
    hero.addEventListener("pointerleave", function () {
      if (frame) cancelAnimationFrame(frame);
      stage.style.setProperty("--px", "0");
      stage.style.setProperty("--py", "0");
    });
  }

  // Cards: 3D tilt with a light that follows the pointer.
  if (finePointer) {
    var cards = document.querySelectorAll(".ai-service-card, .ai-service-project, .ai-service-step");
    cards.forEach(function (card) {
      card.setAttribute("data-ds-tilt", "");
      var tick = 0;
      card.addEventListener("pointermove", function (event) {
        if (tick) cancelAnimationFrame(tick);
        tick = requestAnimationFrame(function () {
          var box = card.getBoundingClientRect();
          var x = (event.clientX - box.left) / box.width;
          var y = (event.clientY - box.top) / box.height;
          card.style.setProperty("--rx", ((0.5 - y) * 9).toFixed(2) + "deg");
          card.style.setProperty("--ry", ((x - 0.5) * 11).toFixed(2) + "deg");
          card.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
          card.style.setProperty("--my", (y * 100).toFixed(1) + "%");
          card.classList.add("is-tilting");
        });
      });
      card.addEventListener("pointerleave", function () {
        if (tick) cancelAnimationFrame(tick);
        card.classList.remove("is-tilting");
      });
    });
  } else {
    document.querySelectorAll(".ai-service-project").forEach(function (card) {
      card.setAttribute("data-ds-tilt", "");
    });
  }

  // Print on demand: the photo and its floating labels turn toward the pointer in 3D.
  var pod = document.querySelector("[data-ds-pod]");
  if (pod && finePointer) {
    var podTick = 0;
    pod.addEventListener("pointermove", function (event) {
      if (podTick) cancelAnimationFrame(podTick);
      podTick = requestAnimationFrame(function () {
        var box = pod.getBoundingClientRect();
        var x = (event.clientX - box.left) / box.width;
        var y = (event.clientY - box.top) / box.height;
        pod.style.setProperty("--rx", ((0.5 - y) * 18).toFixed(2) + "deg");
        pod.style.setProperty("--ry", ((x - 0.5) * 24).toFixed(2) + "deg");
        pod.style.setProperty("--mx", (x * 100).toFixed(1) + "%");
        pod.style.setProperty("--my", (y * 100).toFixed(1) + "%");
        pod.classList.add("is-hot");
      });
    });
    pod.addEventListener("pointerleave", function () {
      if (podTick) cancelAnimationFrame(podTick);
      pod.classList.remove("is-hot");
      pod.style.setProperty("--rx", "0deg");
      pod.style.setProperty("--ry", "0deg");
    });
  }

  // Scroll: images drift inside their cards, the print on demand photo turns in 3D,
  // and the hero stage slides slowly as you leave it.
  var drifting = Array.prototype.slice.call(document.querySelectorAll(".ai-service-project[data-ds-tilt], .ds-pod"));
  var waiting = false;

  function update() {
    waiting = false;
    var vh = window.innerHeight || 800;
    drifting.forEach(function (el) {
      var box = el.getBoundingClientRect();
      if (box.bottom < -100 || box.top > vh + 100) return;
      var progress = (box.top + box.height / 2 - vh / 2) / vh;
      el.style.setProperty("--sp", Math.max(-1, Math.min(1, progress)).toFixed(3));
    });
    if (hero && stage) {
      var heroBox = hero.getBoundingClientRect();
      var out = Math.max(0, Math.min(1, -heroBox.top / Math.max(heroBox.height, 1)));
      stage.style.setProperty("--hs", out.toFixed(3));
    }
  }

  function onScroll() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(update);
  }

  update();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
})();
