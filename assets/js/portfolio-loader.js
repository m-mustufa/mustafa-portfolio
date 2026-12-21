/* Portfolio filter tabs: brief skeleton loader while the grid changes. Filtering itself is done by Alpine. */
(function () {
  var buttons = document.querySelectorAll(".portfolio-filter");
  var grid = document.querySelector(".portfolio-grid");
  if (!buttons.length || !grid || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var skeleton = document.createElement("div");
  skeleton.className = "portfolio-skeleton";
  skeleton.setAttribute("aria-hidden", "true");
  skeleton.hidden = true;
  grid.parentNode.insertBefore(skeleton, grid);
  var timer = 0;
  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      if (button.classList.contains("is-active")) return;
      var count = parseInt((button.querySelector(".portfolio-filter-count") || {}).textContent, 10) || 6;
      skeleton.innerHTML = "";
      for (var i = 0; i < Math.min(count, 6); i += 1) skeleton.appendChild(document.createElement("div"));
      grid.classList.add("is-loading");
      grid.setAttribute("aria-busy", "true");
      skeleton.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(function () {
        skeleton.hidden = true;
        grid.classList.remove("is-loading");
        grid.removeAttribute("aria-busy");
      }, 650);
    });
  });
})();
