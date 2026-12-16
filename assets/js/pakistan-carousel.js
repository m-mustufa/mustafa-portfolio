(function () {
  var root = document.querySelector("[data-pk-carousel]");
  if (!root) return;
  var slides = root.querySelectorAll(".pk-slide");
  var captions = root.querySelectorAll(".pk-caption");
  var dots = root.querySelectorAll(".pk-dot");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var index = 0;
  var timer = null;
  function show(i) {
    index = (i + slides.length) % slides.length;
    slides.forEach(function (el, n) { el.classList.toggle("is-active", n === index); });
    captions.forEach(function (el, n) { el.classList.toggle("is-active", n === index); });
    dots.forEach(function (el, n) { el.classList.toggle("is-active", n === index); el.setAttribute("aria-current", n === index ? "true" : "false"); });
  }
  function start() { if (!reduce && !timer) timer = setInterval(function () { show(index + 1); }, 4000); }
  function stop() { clearInterval(timer); timer = null; }
  dots.forEach(function (el, n) { el.addEventListener("click", function () { show(n); stop(); start(); }); });
  root.addEventListener("mouseenter", stop);
  root.addEventListener("mouseleave", start);
  document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
  show(0);
  start();
})();
