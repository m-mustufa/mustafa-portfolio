/* Service pages: scroll reveal. Content stays visible if this script fails or motion is reduced. */
(function () {
  var root = document.documentElement;
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var sections = document.querySelectorAll(".ai-service-reveal");
  if (!sections.length) return;
  sections.forEach(function (section) {
    var items = section.querySelectorAll(":scope > div [class*='grid'] > *, :scope > div > ol > li, :scope > div details");
    items.forEach(function (item, index) {
      item.classList.add("sm-item");
      item.style.setProperty("--sm-delay", Math.min(index, 8) * 70 + "ms");
    });
  });
  root.classList.add("sm-ready");
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("sm-in");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  sections.forEach(function (section) { observer.observe(section); });
})();
