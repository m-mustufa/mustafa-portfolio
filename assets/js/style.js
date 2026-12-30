document.addEventListener("DOMContentLoaded", () => {
  const menuToggle = document.getElementById("menuToggle");
  const mainNav = document.getElementById("mainNav");

  if (menuToggle && mainNav) {
    menuToggle.addEventListener("click", () => {
      const isOpen = !mainNav.classList.toggle("hidden");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
    });

    mainNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        if (window.innerWidth < 768) {
          mainNav.classList.add("hidden");
          menuToggle.setAttribute("aria-expanded", "false");
        }
      });
    });
  }

  const header = document.querySelector("header");
  if (header) {
    let headerFrame = 0;
    const paintHeader = () => {
      headerFrame = 0;
      header.classList.toggle("active", window.scrollY > 20);
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.min(Math.max(window.scrollY / scrollable, 0), 1) : 0;
      header.style.setProperty("--scroll-progress", progress.toFixed(4));
    };
    const updateHeader = () => {
      if (!headerFrame) headerFrame = window.requestAnimationFrame(paintHeader);
    };
    paintHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader, { passive: true });
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const delayedAutoplayVideos = document.querySelectorAll("video[data-autoplay-after-load]");

  delayedAutoplayVideos.forEach((video) => {
    let playbackStarted = false;
    video.muted = true;
    video.defaultMuted = true;
    video.addEventListener("ended", () => {
      playbackStarted = false;
      video.load();
    });

    const startPlayback = () => {
      video.play()
        .then(() => { playbackStarted = true; })
        .catch(() => {
          // Browser autoplay policies can still block playback. Native controls remain available.
        });
    };

    const playWhenReady = () => {
      if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        startPlayback();
        return;
      }

      video.addEventListener("canplay", startPlayback, { once: true });
    };

    if (document.readyState === "complete") playWhenReady();
    else window.addEventListener("load", playWhenReady, { once: true });

    if (video.hasAttribute("data-pause-outside-viewport") && "IntersectionObserver" in window) {
      const visibilityObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!playbackStarted) return;
          if (!entry.isIntersecting) video.pause();
          else if (video.paused && video.currentTime > 0 && !video.ended) startPlayback();
        });
      }, { threshold: 0.18 });
      visibilityObserver.observe(video);
    }
  });

  let scrollTopButton = document.getElementById("scrollToTop");
  const isBlogPage = document.body.classList.contains("blog-page")
    || document.body.classList.contains("blog-post-page");

  if (!scrollTopButton && isBlogPage) {
    scrollTopButton = document.createElement("button");
    scrollTopButton.id = "scrollToTop";
    scrollTopButton.className = "scroll-to-top";
    scrollTopButton.type = "button";
    scrollTopButton.setAttribute("aria-label", "Scroll back to top");
    scrollTopButton.title = "Back to top";
    scrollTopButton.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 15l6-6 6 6" />
      </svg>
    `;
    document.body.appendChild(scrollTopButton);
  }

  if (scrollTopButton) {
    const updateScrollTopButton = () => {
      scrollTopButton.classList.toggle("is-visible", window.scrollY > 600);
    };

    updateScrollTopButton();
    window.addEventListener("scroll", updateScrollTopButton, { passive: true });
    scrollTopButton.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    });
  }

  if (document.body.classList.contains("blog-post-page")) {
    const article = document.querySelector(".article-prose");
    const tocLinks = Array.from(document.querySelectorAll('.article-toc a[href^="#"]'));

    if (article) {
      const progress = document.createElement("div");
      progress.className = "article-reading-progress";
      progress.setAttribute("role", "progressbar");
      progress.setAttribute("aria-label", "Article reading progress");
      progress.setAttribute("aria-valuemin", "0");
      progress.setAttribute("aria-valuemax", "100");
      progress.setAttribute("aria-valuenow", "0");
      progress.innerHTML = '<span aria-hidden="true"></span>';
      document.body.appendChild(progress);

      const tocSections = tocLinks
        .map((link) => {
          const targetId = decodeURIComponent(link.getAttribute("href").slice(1));
          return { link, section: document.getElementById(targetId) };
        })
        .filter((item) => item.section);

      let readingFrame = 0;
      const updateReadingState = () => {
        readingFrame = 0;
        const viewportAnchor = window.scrollY + Math.min(window.innerHeight * 0.3, 220);
        const articleStart = article.getBoundingClientRect().top + window.scrollY;
        const articleEnd = articleStart + article.offsetHeight - Math.max(window.innerHeight * 0.55, 320);
        const readingRange = Math.max(articleEnd - articleStart, 1);
        const readingPercent = Math.round(Math.min(1, Math.max(0, (viewportAnchor - articleStart) / readingRange)) * 100);

        progress.style.setProperty("--reading-progress", `${readingPercent}%`);
        progress.setAttribute("aria-valuenow", String(readingPercent));

        const tocAnchor = Math.min(window.innerHeight * 0.42, 340);
        let activeItem = null;
        tocSections.forEach((item) => {
          const sectionTop = item.section.getBoundingClientRect().top;
          if (sectionTop <= tocAnchor) activeItem = item;
        });

        tocSections.forEach((item) => {
          const isActive = item === activeItem;
          item.link.classList.toggle("is-active", isActive);
          if (isActive) item.link.setAttribute("aria-current", "location");
          else item.link.removeAttribute("aria-current");
        });
      };

      const requestReadingUpdate = () => {
        if (readingFrame) return;
        readingFrame = window.requestAnimationFrame(updateReadingState);
      };

      updateReadingState();
      window.addEventListener("scroll", requestReadingUpdate, { passive: true });
      window.addEventListener("resize", requestReadingUpdate);
      window.addEventListener("hashchange", requestReadingUpdate);
      window.addEventListener("pageshow", requestReadingUpdate);
      window.addEventListener("load", requestReadingUpdate, { once: true });
      window.setTimeout(requestReadingUpdate, 600);

      article.querySelectorAll("pre").forEach((pre) => {
        const code = pre.querySelector("code");
        if (!code || pre.closest(".article-code-shell")) return;

        const shell = document.createElement("div");
        shell.className = "article-code-shell";
        pre.parentNode.insertBefore(shell, pre);
        shell.appendChild(pre);

        const copyButton = document.createElement("button");
        copyButton.className = "article-copy-code";
        copyButton.type = "button";
        copyButton.textContent = "Copy code";
        copyButton.setAttribute("aria-label", "Copy code snippet");
        copyButton.setAttribute("aria-live", "polite");
        shell.appendChild(copyButton);

        copyButton.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(code.innerText);
            copyButton.textContent = "Copied";
            copyButton.classList.add("is-copied");
          } catch (error) {
            copyButton.textContent = "Copy failed";
          }

          window.setTimeout(() => {
            copyButton.textContent = "Copy code";
            copyButton.classList.remove("is-copied");
          }, 1800);
        });
      });

      const revealTargets = document.querySelectorAll([
        ".article-experience-note",
        ".article-inline-figure",
        ".article-prose blockquote",
        ".article-prose table",
        ".article-service-cta",
        ".article-author",
        ".article-related-card"
      ].join(","));

      if (!reducedMotion && "IntersectionObserver" in window) {
        document.body.classList.add("has-article-reveals");
        const revealObserver = new IntersectionObserver((entries, observer) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          });
        }, { rootMargin: "0px 0px -10%", threshold: 0.08 });

        revealTargets.forEach((target, index) => {
          target.classList.add("article-reveal");
          target.style.setProperty("--article-reveal-delay", `${Math.min(index % 3, 2) * 70}ms`);
          revealObserver.observe(target);
        });
      }
    }
  }

  const hero = document.querySelector(".hero-shell");
  const scene = document.getElementById("heroScene");

  if (hero && scene && !reducedMotion) {
    const canTrackPointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    if (canTrackPointer) {
      let pointerFrame = 0;

      hero.addEventListener("pointermove", (event) => {
        if (pointerFrame) window.cancelAnimationFrame(pointerFrame);

        pointerFrame = window.requestAnimationFrame(() => {
          const bounds = hero.getBoundingClientRect();
          const pointerX = event.clientX - bounds.left;
          const pointerY = event.clientY - bounds.top;
          const normalizedX = pointerX / bounds.width - 0.5;
          const normalizedY = pointerY / bounds.height - 0.5;

          hero.style.setProperty("--pointer-x", `${pointerX}px`);
          hero.style.setProperty("--pointer-y", `${pointerY}px`);
          hero.style.setProperty("--ambient-one-x", `${normalizedX * 10}px`);
          hero.style.setProperty("--ambient-one-y", `${normalizedY * 8}px`);
          hero.style.setProperty("--ambient-two-x", `${normalizedX * -7}px`);
          hero.style.setProperty("--ambient-two-y", `${normalizedY * -6}px`);
          hero.classList.add("is-pointer-active");
        });
      });

      hero.addEventListener("pointerleave", () => {
        if (pointerFrame) window.cancelAnimationFrame(pointerFrame);
        pointerFrame = 0;
        hero.classList.remove("is-pointer-active");
        hero.style.setProperty("--ambient-one-x", "0px");
        hero.style.setProperty("--ambient-one-y", "0px");
        hero.style.setProperty("--ambient-two-x", "0px");
        hero.style.setProperty("--ambient-two-y", "0px");
      });
    }

    const updateSceneScroll = () => {
      const bounds = hero.getBoundingClientRect();
      const progress = Math.min(Math.max(-bounds.top / Math.max(bounds.height, 1), 0), 1);
      scene.style.setProperty("--scene-scroll", `${progress * 28}px`);
    };

    updateSceneScroll();
    window.addEventListener("scroll", updateSceneScroll, { passive: true });
  }

  const projectFrame = scene?.querySelector("[data-project-frame]");

  if (scene && projectFrame) {
    const projects = [
      {
        name: "CultureAI",
        kicker: "Flagship SaaS build",
        kind: "AI employee engagement SaaS",
        status: "Live product",
        href: "https://app.startcultureai.com/",
        avif: "assets/img/portfolio/cultureai-ai-employee-engagement-saas-dashboard-banner-600w.avif",
        image: "assets/img/portfolio/cultureai-ai-employee-engagement-saas-dashboard-banner-600w.jpg",
        alt: "CultureAI employee engagement SaaS dashboard and survey analytics",
        badges: [
          ["react", "React", "Interface"],
          ["nodedotjs", "Node.js", "Express API"],
          ["mongodb", "MongoDB", "Data"],
          ["shield", "Clerk", "Auth + roles"],
          ["stripe", "Stripe", "Billing"],
          ["ai", "OpenAI", "Intelligence"],
        ],
      },
      {
        name: "Shopify Social Image Automation",
        kicker: "Shopify automation build",
        kind: "Branded social image app",
        status: "Portfolio project",
        href: "https://aisaaswithmustafa.com/portfolio",
        avif: "assets/img/portfolio/shopify-social-image-automation-whatsapp-open-graph-nodejs-app-600w.avif",
        image: "assets/img/portfolio/shopify-social-image-automation-whatsapp-open-graph-nodejs-app-600w.jpg",
        alt: "Shopify social image automation app generating branded product images for WhatsApp and Open Graph previews",
        badges: [
          ["shopify", "Shopify", "App platform"],
          ["nodedotjs", "Node.js", "Express API"],
          ["graphql", "GraphQL", "Admin API"],
          ["webhook", "Webhooks", "Automation"],
          ["image", "Sharp", "Image rendering"],
          ["vercel", "Vercel", "Deployment"],
        ],
      },
      {
        name: "BWL League",
        kicker: "Production sports build",
        kind: "Multi-role sports platform",
        status: "Live platform",
        href: "https://bwlleague.com/",
        avif: "assets/img/portfolio/football-tournament-dashboard-nextjs-supabase-postgresql-600w.avif",
        image: "assets/img/portfolio/football-tournament-dashboard-nextjs-supabase-postgresql-600w.jpg",
        alt: "BWL League multi-role football tournament dashboard with live standings and team management",
        badges: [
          ["nextdotjs", "Next.js", "Web app"],
          ["supabase", "Supabase", "Backend"],
          ["postgresql", "PostgreSQL", "Database"],
          ["realtime", "Realtime", "Live scores"],
          ["shield", "RLS", "Access control"],
          ["android", "Android", "Mobile support"],
        ],
      },
      {
        name: "AutoLeap",
        kicker: "Enterprise SaaS build",
        kind: "Automotive repair SaaS",
        status: "Production SaaS",
        href: "https://autoleap.com/",
        avif: "assets/img/portfolio/autoleap-dashboard-saas-600w.avif",
        image: "assets/img/portfolio/autoleap-dashboard-saas-600w.jpg",
        alt: "AutoLeap automotive repair SaaS dashboard showing business performance and customer reviews",
        badges: [
          ["angular", "Angular", "Frontend"],
          ["typescript", "TypeScript", "Application"],
          ["nodedotjs", "Node.js", "Services"],
          ["mongodb", "MongoDB", "Data"],
          ["reactivex", "RxJS", "State"],
          ["api", "REST APIs", "Integration"],
        ],
      },
      {
        name: "Apex Logistics",
        kicker: "Offline-first PWA build",
        kind: "GCC logistics platform",
        status: "Live PWA",
        href: "https://apexlogistics.life/",
        avif: "assets/img/portfolio/apex-logistics-driver-job-marketplace-react-tanstack-pwa-600w.avif",
        image: "assets/img/portfolio/apex-logistics-driver-job-marketplace-react-tanstack-pwa-600w.jpg",
        alt: "Apex Logistics GCC freight platform with shipment quotes and driver workflows",
        badges: [
          ["react", "React 19", "Interface"],
          ["tanstack", "TanStack", "Data sync"],
          ["typescript", "TypeScript", "Application"],
          ["firebase", "Firestore", "Cloud data"],
          ["pwa", "PWA", "Offline app"],
          ["database", "IndexedDB", "Local queue"],
        ],
      },
      {
        name: "JobHunter",
        kicker: "AI agent build",
        kind: "AI job application agent",
        status: "Live AI app",
        href: "https://jobhunter-lemon.vercel.app/",
        avif: "assets/img/portfolio/ai-react-nextjs-job-search-agent-banner-600w.avif",
        image: "assets/img/portfolio/ai-react-nextjs-job-search-agent-banner-600w.jpg",
        alt: "JobHunter AI job search and CV tailoring agent built with React and Next.js",
        badges: [
          ["nextdotjs", "Next.js", "Web app"],
          ["typescript", "TypeScript", "Application"],
          ["ai", "AI Agents", "Automation"],
          ["document", "CV Tailoring", "Documents"],
          ["search", "Job Search", "Discovery"],
          ["workflow", "Workflows", "Applications"],
        ],
      },
    ];
    const projectSource = projectFrame.querySelector("[data-project-source]");
    const projectImage = projectFrame.querySelector("[data-project-image]");
    const projectBadges = Array.from(scene.querySelectorAll(".stack-badge"));
    let projectIndex = 0;
    let projectTimer = 0;
    let settleTimer = 0;
    let isSwitchingProject = false;

    const preloadProject = (index) => {
      const preload = new Image();
      preload.src = projects[index].avif;
    };

    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(() => preloadProject(1), { timeout: 1200 });
    } else {
      window.setTimeout(() => preloadProject(1), 500);
    }

    const renderProject = async (nextIndex) => {
      const project = projects[nextIndex];
      projectFrame.href = project.href;
      if (projectSource) projectSource.srcset = project.avif;
      if (projectImage) {
        projectImage.src = project.image;
        projectImage.alt = project.alt;
      }
      scene.querySelectorAll("[data-project-name], [data-project-title]").forEach((element) => {
        element.textContent = project.name;
      });
      const kind = scene.querySelector("[data-project-kind]");
      const status = scene.querySelector("[data-project-status]");
      const kicker = scene.querySelector("[data-project-kicker]");
      const stack = scene.querySelector(".project-stack-badges");
      if (kind) kind.textContent = project.kind;
      if (status) status.textContent = project.status;
      if (kicker) kicker.textContent = project.kicker;
      if (stack) stack.setAttribute("aria-label", `${project.name} technology stack`);
      projectBadges.forEach((badge, index) => {
        const [icon, title, detail] = project.badges[index];
        const badgeIcon = badge.querySelector("img");
        const badgeTitle = badge.querySelector("strong");
        const badgeDetail = badge.querySelector("small");
        if (badgeIcon) {
          badgeIcon.src = `assets/icons/stack/${icon}.svg`;
          badgeIcon.alt = `${title} logo`;
        }
        if (badgeTitle) badgeTitle.textContent = title;
        if (badgeDetail) badgeDetail.textContent = detail;
      });

      if (projectImage) {
        await Promise.race([
          projectImage.decode().catch(() => undefined),
          new Promise((resolve) => window.setTimeout(resolve, 350)),
        ]);
      }

      projectIndex = nextIndex;
      preloadProject((projectIndex + 1) % projects.length);

      if (reducedMotion) {
        isSwitchingProject = false;
        return;
      }
      void scene.offsetWidth;
      scene.classList.replace("is-transitioning", "is-entering");
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        scene.classList.remove("is-entering");
        scene.classList.add("has-advanced");
        isSwitchingProject = false;
      }, 1000);
    };

    const advanceProject = () => {
      if (isSwitchingProject) return;
      if (scene.matches(":hover") || scene.contains(document.activeElement)) {
        projectTimer = window.setTimeout(advanceProject, 350);
        return;
      }
      isSwitchingProject = true;
      const nextIndex = (projectIndex + 1) % projects.length;
      projectTimer = window.setTimeout(advanceProject, 4000);
      if (reducedMotion) {
        renderProject(nextIndex);
        return;
      }
      scene.classList.remove("has-advanced", "is-entering");
      scene.classList.add("is-transitioning");
      window.setTimeout(() => renderProject(nextIndex), 520);
    };

    projectTimer = window.setTimeout(advanceProject, 4000);
  }

  const canvas = document.getElementById("heroParticles");
  if (canvas && hero) {
    const context = canvas.getContext("2d", { alpha: true });
    let width = 0;
    let height = 0;
    let particles = [];
    let animationFrame = 0;
    let isVisible = true;

    const makeParticle = () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.45 + Math.random() * 1.25,
      speedX: (Math.random() - 0.5) * 0.09,
      speedY: -0.025 - Math.random() * 0.08,
      alpha: 0.12 + Math.random() * 0.4,
    });

    const resizeCanvas = () => {
      const bounds = hero.getBoundingClientRect();
      width = Math.max(Math.round(bounds.width), 1);
      height = Math.max(Math.round(bounds.height), 1);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      const particleCount = width < 768 ? 22 : 42;
      particles = Array.from({ length: particleCount }, makeParticle);
    };

    const drawParticles = () => {
      context.clearRect(0, 0, width, height);

      particles.forEach((particle) => {
        if (!reducedMotion) {
          particle.x += particle.speedX;
          particle.y += particle.speedY;
          if (particle.y < -4) particle.y = height + 4;
          if (particle.x < -4) particle.x = width + 4;
          if (particle.x > width + 4) particle.x = -4;
        }

        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fillStyle = `rgba(91, 221, 229, ${particle.alpha})`;
        context.fill();
      });

      if (!reducedMotion && isVisible) {
        animationFrame = window.requestAnimationFrame(drawParticles);
      }
    };

    const startParticles = () => {
      if (!animationFrame && !reducedMotion) {
        animationFrame = window.requestAnimationFrame(drawParticles);
      }
    };

    resizeCanvas();
    drawParticles();
    window.addEventListener("resize", resizeCanvas, { passive: true });

    if ("IntersectionObserver" in window && !reducedMotion) {
      const heroObserver = new IntersectionObserver((entries) => {
        isVisible = entries[0].isIntersecting;
        if (isVisible) {
          startParticles();
        } else if (animationFrame) {
          window.cancelAnimationFrame(animationFrame);
          animationFrame = 0;
        }
      });
      heroObserver.observe(hero);
    }
  }

  const capabilities = document.querySelector(".capabilities-section");

  if (capabilities) {
    const canTrackPointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (canTrackPointer && !reducedMotion) {
      capabilities.querySelectorAll("[data-capability-card]").forEach((card) => {
        let capabilityFrame = 0;

        card.addEventListener("pointermove", (event) => {
          if (capabilityFrame) window.cancelAnimationFrame(capabilityFrame);
          capabilityFrame = window.requestAnimationFrame(() => {
            const bounds = card.getBoundingClientRect();
            const x = (event.clientX - bounds.left) / bounds.width - 0.5;
            const y = (event.clientY - bounds.top) / bounds.height - 0.5;
            card.style.setProperty("--cap-x", `${x * 7}px`);
            card.style.setProperty("--cap-y", `${y * 5}px`);
          });
        });

        card.addEventListener("pointerleave", () => {
          card.style.setProperty("--cap-x", "0px");
          card.style.setProperty("--cap-y", "0px");
        });
      });
    }
  }

  const workSection = document.querySelector(".work-section");

  if (workSection && "IntersectionObserver" in window && !reducedMotion) {
    const workCards = Array.from(workSection.querySelectorAll("[data-work-card]"));
    workSection.classList.add("motion-ready");

    const workObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5%" });

    workCards.forEach((card) => workObserver.observe(card));
  }

  const whySection = document.querySelector(".why-section");

  if (whySection && "IntersectionObserver" in window && !reducedMotion) {
    const whyItems = Array.from(whySection.querySelectorAll("[data-why-card]"));
    whySection.classList.add("motion-ready");

    const whyObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.14, rootMargin: "0px 0px -5%" });

    whyItems.forEach((item) => whyObserver.observe(item));
  }

  const contactSection = document.querySelector(".contact-section");

  if (contactSection && "IntersectionObserver" in window && !reducedMotion) {
    const contactCards = Array.from(contactSection.querySelectorAll("[data-contact-card]"));
    contactSection.classList.add("motion-ready");

    const contactObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5%" });

    contactCards.forEach((card) => contactObserver.observe(card));
  }

  // Load the testimonial slider only when visitors approach that section.
  const testimonials = document.querySelector(".testimonials-swiper");
  if (testimonials) {
    let swiperRequested = false;

    const loadSwiper = () => {
      if (swiperRequested) return;
      swiperRequested = true;

      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.css";
      document.head.appendChild(stylesheet);

      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.js";
      script.onload = () => {
        new Swiper(".testimonials-swiper", {
          slidesPerView: 1,
          spaceBetween: 20,
          navigation: {
            nextEl: ".swiper-button-next",
            prevEl: ".swiper-button-prev",
          },
          loop: true,
          autoplay: { delay: 6000, disableOnInteraction: true },
          breakpoints: {
            768: { slidesPerView: 2 },
            1024: { slidesPerView: 3 },
          },
        });
      };
      document.head.appendChild(script);
    };

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          loadSwiper();
        }
      }, { rootMargin: "400px 0px" });
      observer.observe(testimonials);
    } else {
      loadSwiper();
    }
  }
});

// Privacy-conscious site measurement. Analytics is denied by default and the
// Google tag is only loaded after a visitor explicitly accepts analytics
// cookies. Event metadata never includes form values, assistant questions,
// email addresses, or other user-provided text.
(function initializeSiteAnalytics() {
  "use strict";

  if (window.__mustafaAnalyticsInitialized) return;
  window.__mustafaAnalyticsInitialized = true;

  const measurementId = "G-7YQ91FHWS6";
  const productionHosts = new Set([
    "aisaaswithmustafa.com",
    "www.aisaaswithmustafa.com"
  ]);
  const previewHosts = new Set(["", "localhost", "127.0.0.1"]);
  const consentStorageKey = "mustafa_analytics_consent_v1";
  const confirmedLeadStorageKey = "mustafa_confirmed_project_request_v1";
  const consentStylesVersion = "20261010";
  const startedForms = new WeakSet();

  // Cloudflare Turnstile keeps Formspree spam out without sending visitors to
  // Formspree's own captcha page. The script loads only when someone first
  // touches a project form, and the widget stays hidden unless it needs a click.
  const TURNSTILE_SITE_KEY = "0x4AAAAAAGdSw9i814zCCyHt";
  const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  let turnstileLoading = null;

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (!turnstileLoading) {
      turnstileLoading = new Promise(function (resolve, reject) {
        const script = document.createElement("script");
        script.src = TURNSTILE_SRC;
        script.async = true;
        script.onload = function () { resolve(window.turnstile); };
        script.onerror = function () { turnstileLoading = null; reject(new Error("Turnstile failed to load")); };
        document.head.appendChild(script);
      });
    }
    return turnstileLoading;
  }

  function mountTurnstile(form) {
    if (!form || form.dataset.turnstileReady) return;
    form.dataset.turnstileReady = "1";
    const mount = document.createElement("div");
    mount.setAttribute("data-turnstile", "");
    mount.style.margin = "0.75rem 0";
    const submitButton = form.querySelector('button[type="submit"]');
    const anchorEl = submitButton ? (submitButton.closest(".contact-form-footer") || submitButton) : null;
    if (anchorEl && anchorEl.parentNode) anchorEl.parentNode.insertBefore(mount, anchorEl);
    else form.appendChild(mount);
    loadTurnstile().then(function (turnstile) {
      turnstile.render(mount, { sitekey: TURNSTILE_SITE_KEY, theme: "dark", appearance: "interaction-only" });
    }).catch(function () {
      form.dataset.turnstileReady = "";
      mount.remove();
    });
  }

  document.addEventListener("focusin", function (event) {
    const form = event.target.closest && event.target.closest("form[data-contact-form]");
    if (form && form.action && form.action.includes("formspree.io")) mountTurnstile(form);
  });
  const currentScript = document.currentScript;
  const isProduction = productionHosts.has(window.location.hostname);
  const canShowConsentUi = isProduction || previewHosts.has(window.location.hostname);
  let analyticsReady = false;
  let googleTagRequested = false;

  function track(eventName, parameters) {
    if (!analyticsReady || typeof window.gtag !== "function") return;
    window.gtag("event", eventName, parameters || {});
  }

  window.siteAnalytics = Object.freeze({ track, showConsentSettings });

  function initializeConsentDefaults() {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function gtag() {
      window.dataLayer.push(arguments);
    };

    window.gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
  }

  function updateConsent(analyticsStorage) {
    if (typeof window.gtag !== "function") return;
    window.gtag("consent", "update", {
      analytics_storage: analyticsStorage,
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
  }

  function enableAnalytics() {
    updateConsent("granted");
    if (!isProduction) return;

    const wasReady = analyticsReady;
    analyticsReady = true;

    if (googleTagRequested) {
      if (!wasReady) {
        window.gtag("event", "page_view", {
          page_location: window.location.href,
          page_title: document.title
        });
      }
      return;
    }

    window.gtag("js", new Date());
    window.gtag("config", measurementId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      send_page_view: true
    });

    const googleTag = document.createElement("script");
    googleTag.async = true;
    googleTag.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(measurementId);
    document.head.appendChild(googleTag);
    googleTagRequested = true;
  }

  function clearAnalyticsCookies() {
    const cookieNames = document.cookie
      .split(";")
      .map(function getCookieName(cookie) {
        return cookie.split("=")[0].trim();
      })
      .filter(function isGoogleAnalyticsCookie(name) {
        return name === "_ga" || name.indexOf("_ga_") === 0;
      });

    cookieNames.forEach(function expireCookie(name) {
      document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax";
      if (isProduction) {
        document.cookie = name + "=; Max-Age=0; Path=/; Domain=.aisaaswithmustafa.com; SameSite=Lax";
      }
    });
  }

  function disableAnalytics() {
    analyticsReady = false;
    updateConsent("denied");
    clearAnalyticsCookies();
  }

  function readConsentPreference() {
    try {
      const value = window.localStorage.getItem(consentStorageKey);
      return value === "granted" || value === "denied" ? value : null;
    } catch (error) {
      return null;
    }
  }

  function saveConsentPreference(value) {
    try {
      window.localStorage.setItem(consentStorageKey, value);
    } catch (error) {
      // A blocked storage API should not prevent the visitor from making a
      // choice for the current page.
    }
  }

  function ensureConsentStyles() {
    if (document.querySelector("[data-cookie-consent-styles]")) return;

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.dataset.cookieConsentStyles = "true";

    if (currentScript && currentScript.src) {
      stylesheet.href = new URL(
        "../css/cookie-consent.css?v=" + consentStylesVersion,
        currentScript.src
      ).href;
    } else {
      stylesheet.href = "/assets/css/cookie-consent.css?v=" + consentStylesVersion;
    }

    document.head.appendChild(stylesheet);
  }

  function hideConsentBanner() {
    const banner = document.querySelector("[data-cookie-consent-banner]");
    if (banner) banner.hidden = true;
    document.documentElement.classList.remove("has-cookie-consent-banner");
  }

  function applyConsentPreference(value) {
    saveConsentPreference(value);
    hideConsentBanner();

    if (value === "granted") {
      enableAnalytics();
    } else {
      disableAnalytics();
    }
  }

  function createConsentBanner() {
    let banner = document.querySelector("[data-cookie-consent-banner]");
    if (banner) return banner;

    banner = document.createElement("section");
    banner.className = "cookie-consent-banner";
    banner.dataset.cookieConsentBanner = "true";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-labelledby", "cookie-consent-title");
    banner.setAttribute("aria-describedby", "cookie-consent-description");
    banner.innerHTML = [
      '<div class="cookie-consent-card">',
      '  <div class="cookie-consent-copy">',
      '    <p class="cookie-consent-eyebrow">Your privacy</p>',
      '    <h2 id="cookie-consent-title">Optional analytics cookies</h2>',
      '    <p id="cookie-consent-description">I use Google Analytics to understand which pages and features are useful. Analytics only starts if you accept, and advertising cookies stay disabled.</p>',
      "  </div>",
      '  <div class="cookie-consent-actions">',
      '    <button type="button" class="cookie-consent-button cookie-consent-button-secondary" data-cookie-consent-deny>Only necessary</button>',
      '    <button type="button" class="cookie-consent-button cookie-consent-button-primary" data-cookie-consent-accept>Accept analytics</button>',
      "  </div>",
      "</div>"
    ].join("");

    banner.querySelector("[data-cookie-consent-deny]").addEventListener("click", function denyAnalytics() {
      applyConsentPreference("denied");
    });
    banner.querySelector("[data-cookie-consent-accept]").addEventListener("click", function acceptAnalytics() {
      applyConsentPreference("granted");
    });

    document.body.appendChild(banner);
    return banner;
  }

  function showConsentSettings(shouldFocus) {
    if (!canShowConsentUi) return;
    const banner = createConsentBanner();
    banner.hidden = false;
    document.documentElement.classList.add("has-cookie-consent-banner");

    if (shouldFocus) {
      const firstAction = banner.querySelector("[data-cookie-consent-deny]");
      if (firstAction) firstAction.focus();
    }
  }

  function ensureConsentSettingsControl() {
    if (!canShowConsentUi || document.querySelector("[data-cookie-settings]")) return;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "cookie-settings-link";
    button.dataset.cookieSettings = "true";
    button.textContent = "Cookie settings";
    button.addEventListener("click", function reopenConsentSettings() {
      showConsentSettings(true);
    });

    const pageFooter = Array.from(document.querySelectorAll("body > footer")).pop();
    if (pageFooter) {
      pageFooter.appendChild(button);
    } else {
      button.classList.add("cookie-settings-link-floating");
      document.body.appendChild(button);
    }
  }

  function startMeasurement() {
    if (!canShowConsentUi) return;

    initializeConsentDefaults();
    ensureConsentStyles();
    ensureConsentSettingsControl();

    const query = new URLSearchParams(window.location.search);
    const forceBanner = query.get("consent") === "show" || query.get("fc") === "alwaysshow";
    const preference = forceBanner ? null : readConsentPreference();

    if (preference === "granted") {
      enableAnalytics();
    } else if (preference === "denied") {
      disableAnalytics();
    } else {
      showConsentSettings(false);
    }
  }

  document.addEventListener("focusin", function handleFormStart(event) {
    const form = event.target.closest("form");
    if (!form || startedForms.has(form)) return;

    if (form.matches("[data-ask-form]")) {
      startedForms.add(form);
      track("ask_mustafa_open", { interaction_type: "input_focus" });
      return;
    }

    if (form.action && form.action.includes("formspree.io")) {
      startedForms.add(form);
      track("contact_form_start", { form_name: "project_request" });
    }
  });

  document.addEventListener("submit", function handleTrackedSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;

    if (form.matches("[data-ask-form]")) {
      track("ask_mustafa_question", { assistant_name: "ask_mustafa" });
      return;
    }

    if (form.matches("[data-contact-form]") && form.action.includes("formspree.io")) {
      event.preventDefault();
      submitProjectRequest(form);
    }
  }, true);

  async function submitProjectRequest(form) {
    if (form.dataset.submitting === "true") return;

    const submitButton = form.querySelector('button[type="submit"]');
    const status = form.querySelector("[data-contact-form-status]");
    const originalButtonHtml = submitButton ? submitButton.innerHTML : "";

    mountTurnstile(form);
    const tokenField = form.querySelector('[name="cf-turnstile-response"]');
    if (form.querySelector("[data-turnstile]") && (!tokenField || !tokenField.value)) {
      if (status) {
        status.hidden = false;
        status.classList.remove("is-error");
        status.textContent = "Checking that you are human. Please press Send again in a moment.";
      }
      return;
    }

    form.dataset.submitting = "true";

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Sending...";
    }
    if (status) {
      status.hidden = false;
      status.classList.remove("is-error");
      status.textContent = "Sending your project request...";
    }

    try {
      const response = await fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" }
      });

      let responseBody = null;
      try {
        responseBody = await response.json();
      } catch (error) {
        // Some Formspree responses do not include a JSON body.
      }

      if (!response.ok) {
        const responseMessage = responseBody && typeof responseBody.error === "string"
          ? responseBody.error
          : "";
        const captchaRequired = response.status === 403 && /captcha|recaptcha|custom key/i.test(responseMessage);

        if (captchaRequired) {
          if (status) {
            status.textContent = "Opening Formspree's verification step...";
          }
          track("contact_form_verification", { form_name: "project_request" });
          HTMLFormElement.prototype.submit.call(form);
          return;
        }

        const submissionError = new Error(responseMessage || "Formspree rejected the request.");
        submissionError.status = response.status;
        throw submissionError;
      }

      track("contact_form_submit", { form_name: "project_request" });
      try {
        window.sessionStorage.setItem(confirmedLeadStorageKey, "1");
      } catch (error) {
        // The local confirmation marker is optional; form delivery succeeded.
      }
      window.location.assign("/thanks.html");
    } catch (error) {
      form.dataset.submitting = "false";
      const turnstileMount = form.querySelector("[data-turnstile]");
      if (turnstileMount && window.turnstile) {
        try { window.turnstile.reset(turnstileMount); } catch (resetError) { /* widget not ready */ }
      }
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.innerHTML = originalButtonHtml;
      }
      if (status) {
        status.hidden = false;
        status.classList.add("is-error");
        status.textContent = error && error.status === 429
          ? "Too many requests were sent recently. Please wait a minute and try again."
          : "I couldn't send that request. Please try again or email me directly.";
      }
      console.error("Project request submission failed.", error);
    }
  }

  document.addEventListener("click", function handleTrackedClick(event) {
    const target = event.target.closest("a, button");
    if (!target) return;

    if (target.matches("[data-ask-open]")) {
      track("ask_mustafa_open", { interaction_type: "launcher" });
      return;
    }

    if (!(target instanceof HTMLAnchorElement)) return;
    const href = target.href || "";

    const serviceCtaAction = target.dataset.serviceCta;
    if (serviceCtaAction) {
      track("service_cta_click", {
        service_page: document.body.dataset.servicePage || "unknown",
        cta_action: serviceCtaAction,
        cta_location: target.dataset.ctaLocation || "unknown",
        link_text: (target.textContent || "").trim().slice(0, 80)
      });
    }

    if (target.hasAttribute("download")) {
      track("file_download", {
        file_name: href.split("/").pop() || "download",
        link_text: (target.textContent || "").trim().slice(0, 80)
      });
      return;
    }

    const contactChannels = [
      ["upwork.com", "upwork"],
      ["linkedin.com", "linkedin"],
      ["wa.me/", "whatsapp"],
      ["calendly.com", "calendly"],
      ["mailto:", "email"],
      ["tel:", "phone"]
    ];
    const channel = contactChannels.find(function findChannel(entry) {
      return href.includes(entry[0]);
    });

    if (channel) {
      track("contact_channel_click", { channel: channel[1] });
      return;
    }

    if (href.endsWith("#contact") || href.includes("/#contact")) {
      track("contact_cta_click", {
        link_text: (target.textContent || "").trim().slice(0, 80)
      });
    }
  });

  startMeasurement();

  if (window.location.pathname === "/thanks.html" || window.location.pathname === "/thanks") {
    let confirmedLead = false;
    try {
      confirmedLead = window.sessionStorage.getItem(confirmedLeadStorageKey) === "1";
      window.sessionStorage.removeItem(confirmedLeadStorageKey);
    } catch (error) {
      confirmedLead = false;
    }

    if (confirmedLead) {
      const trackConfirmedLead = function trackConfirmedLead() {
        track("generate_lead", { form_name: "project_request" });
      };
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", trackConfirmedLead, { once: true });
      } else {
        trackConfirmedLead();
      }
    }
  }
})();
