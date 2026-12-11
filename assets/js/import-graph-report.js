(function importGraphReportPage(root) {
  "use strict";

  if (typeof document === "undefined") return;
  const Core = root.ImportGraphCore;
  if (!Core) return;

  const app = document.querySelector("[data-igr-app]");
  if (!app) return;

  // DOM helper: strictly createElement + textContent/setAttribute (never innerHTML)
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === "className") node.className = v;
        else if (k === "text") node.textContent = String(v);
        else if (k === "hidden") node.hidden = Boolean(v);
        else if (k === "type") node.type = v;
        else node.setAttribute(k, String(v));
      }
    }
    if (children) {
      const list = Array.isArray(children) ? children : [children];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c === null || c === undefined || c === false) continue;
        if (typeof c === "string" || typeof c === "number") {
          node.appendChild(document.createTextNode(String(c)));
        } else {
          node.appendChild(c);
        }
      }
    }
    return node;
  }

  const liveRegion = app.querySelector("[data-igr-live]");
  const metaEl = app.querySelector("[data-igr-meta]");
  const actionsBar = app.querySelector("[data-igr-actions]");
  const feedbackEl = app.querySelector("[data-igr-feedback]");
  const loadingBox = app.querySelector("[data-igr-loading]");
  const emptyBox = app.querySelector("[data-igr-empty]");
  const contentBox = app.querySelector("[data-igr-content]");
  const noticeBox = app.querySelector("[data-igr-notice]");
  const summaryHost = app.querySelector("[data-igr-summary]");

  const printBtn = app.querySelector("[data-igr-print]");
  const jsonBtn = app.querySelector("[data-igr-json]");
  const copyBtn = app.querySelector("[data-igr-copy]");

  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  let reportData = null;
  let received = false;
  let retryTimer = 0;
  let attempts = 0;
  const MAX_ATTEMPTS = 10;
  const RETRY_INTERVAL_MS = 300;

  function announce(msg) {
    if (liveRegion) liveRegion.textContent = msg;
  }

  function setFeedback(msg) {
    if (feedbackEl) {
      feedbackEl.textContent = msg;
      feedbackEl.hidden = !msg;
    }
    if (msg) announce(msg);
  }

  function stopRetries() {
    if (retryTimer) {
      window.clearInterval(retryTimer);
      retryTimer = 0;
    }
  }

  function showEmptyState() {
    stopRetries();
    if (loadingBox) loadingBox.hidden = true;
    if (contentBox) contentBox.hidden = true;
    if (actionsBar) actionsBar.hidden = true;
    if (emptyBox) emptyBox.hidden = false;
    if (metaEl) metaEl.textContent = "No active analysis data in memory.";
    announce("No report data available. Return to the Import Graph Visualizer to analyze a project.");
  }

  function formatDate(isoStr) {
    try {
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return "";
      return d.toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (_) {
      return "";
    }
  }

  function renderReport(data) {
    reportData = data;
    const s = data.summary;

    if (loadingBox) loadingBox.hidden = true;
    if (emptyBox) emptyBox.hidden = true;
    if (contentBox) contentBox.hidden = false;
    if (actionsBar) actionsBar.hidden = false;

    const when = formatDate(data.generatedAt);
    const metaParts = [data.projectName];
    if (when) metaParts.push(when);
    metaParts.push(s.filesScanned.toLocaleString("en-US") + " files scanned");
    if (metaEl) metaEl.textContent = metaParts.join(" · ");

    // Notices
    const warnings = data.warnings ? data.warnings.slice() : [];
    const sk = data.skipped || {};
    const skippedParts = [];
    if (sk.minified) skippedParts.push(sk.minified + " minified/bundled");
    if (sk.binary) skippedParts.push(sk.binary + " binary");
    if (skippedParts.length) {
      warnings.push("Skipped " + skippedParts.join(" and ") + " files automatically.");
    }
    if (noticeBox) {
      if (warnings.length > 0) {
        noticeBox.hidden = false;
        noticeBox.replaceChildren(el("ul", null, warnings.map((w) => el("li", { text: w }))));
      } else {
        noticeBox.hidden = true;
        noticeBox.replaceChildren();
      }
    }

    // One summary row of numbers
    if (summaryHost) {
      const items = [
        { label: "Files scanned", value: s.filesScanned, cls: "" },
        { label: "Internal imports", value: s.importsFound, cls: "" },
        {
          label: "Circular dependencies",
          value: s.circularDependencies,
          cls: s.circularDependencies > 0 ? "is-danger" : "is-ok",
        },
        { label: "Unused files", value: s.unusedFiles, cls: "" },
        { label: "Unresolved imports", value: s.unresolvedImports, cls: "" },
        { label: "External packages", value: s.externalPackages, cls: "" },
      ];
      summaryHost.replaceChildren.apply(
        summaryHost,
        items.map((it) =>
          el("article", { className: "igr-stat" + (it.cls ? " " + it.cls : "") }, [
            el("small", { text: it.label }),
            el("strong", { text: it.value.toLocaleString("en-US") }),
          ])
        )
      );
    }

    // Nav badge counts
    const navCounts = {
      cycles: s.circularDependencies,
      unused: data.unusedFiles.length,
      hubs: Math.min(10, data.hubsByIn.length),
      unresolved: data.unresolvedImports.length + data.caseCollisions.length,
      packages: Math.min(10, data.externalPackages.length),
    };
    Object.keys(navCounts).forEach((k) => {
      const badge = app.querySelector("[data-igr-nav-count='" + k + "']");
      if (badge) badge.textContent = String(navCounts[k]);
    });

    renderCyclesSection(data);
    renderUnusedSection(data);
    renderHubsSection(data);
    renderUnresolvedSection(data);
    renderPackagesSection(data);

    announce(
      "Full import graph report loaded for " + data.projectName + ": " +
      s.filesScanned + " files, " + s.circularDependencies + " circular dependencies."
    );

    // Scroll to requested anchor if opened from a finding card
    const hash = window.location && window.location.hash ? window.location.hash.slice(1) : "";
    const allowedAnchors = new Set(["report-cycles", "report-unused", "report-hubs", "report-unresolved", "report-packages"]);
    if (hash && allowedAnchors.has(hash)) {
      const target = document.getElementById(hash);
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ behavior: reducedMotionQuery.matches ? "auto" : "smooth", block: "start" });
      }
    }
  }

  function renderCyclesSection(data) {
    const host = app.querySelector("[data-igr-section='cycles']");
    if (!host) return;
    if (!data.cycles.length) {
      host.replaceChildren(el("p", { className: "igr-ok-box", text: "No circular dependencies were found in the scanned files." }));
      return;
    }
    const items = data.cycles.map((cycle, idx) => {
      const isSelf = cycle.length === 2 && cycle[0] === cycle[1];
      const displaySteps = cycle.length > 18
        ? cycle.slice(0, 9).concat(["... " + (cycle.length - 13) + " files ..."], cycle.slice(-4))
        : cycle;
      return el("li", { className: "igr-cycle-item" }, [
        el("div", {
          className: "igr-cycle-label",
          text: isSelf ? "Self-import #" + (idx + 1) : "Cycle #" + (idx + 1) + " (" + (cycle.length - 1) + " files)",
        }),
        el("p", { className: "igr-cycle-path", text: displaySteps.join(" -> ") }),
      ]);
    });
    const list = el("ol", { className: "igr-cycle-list" }, items);
    const overflow = data.cyclesOverflow > 0
      ? el("p", { className: "igr-note", text: "And " + data.cyclesOverflow.toLocaleString("en-US") + " more circular dependencies not listed." })
      : null;
    host.replaceChildren(...[list, overflow].filter(Boolean));
  }

  function renderUnusedSection(data) {
    const host = app.querySelector("[data-igr-section='unused']");
    if (!host) return;
    if (!data.unusedFiles.length) {
      host.replaceChildren(el("p", { className: "igr-ok-box", text: "Every scanned file is imported by at least one other file." }));
      return;
    }
    const cap = Math.min(data.unusedFiles.length, 300);
    const rows = data.unusedFiles.slice(0, cap).map((u) => {
      const labelText = u.isLikelyEntryPoint
        ? ("Possible entry point" + (u.entryReason ? " (" + u.entryReason + ")" : ""))
        : "Unused candidate";
      const badgeCls = u.isLikelyEntryPoint ? "igr-badge igr-badge-entry" : "igr-badge igr-badge-unused";
      return el("tr", null, [
        el("td", { className: "igr-mono", text: u.id }),
        el("td", { className: "igr-num", text: String(u.outDegree) }),
        el("td", null, [el("span", { className: badgeCls, text: labelText })]),
      ]);
    });
    const table = el("div", { className: "igr-table-wrap" }, [
      el("table", { className: "igr-table" }, [
        el("caption", { className: "sr-only", text: "Files with zero incoming imports" }),
        el("thead", null, [
          el("tr", null, [
            el("th", { scope: "col", text: "File" }),
            el("th", { scope: "col", text: "Imports (out)" }),
            el("th", { scope: "col", text: "Classification" }),
          ]),
        ]),
        el("tbody", null, rows),
      ]),
    ]);
    const more = data.unusedFiles.length > cap
      ? el("p", { className: "igr-note", text: "Showing first " + cap + " of " + data.unusedFiles.length.toLocaleString("en-US") + " files. Use Download JSON for the complete list." })
      : null;
    host.replaceChildren(...[table, more].filter(Boolean));
  }

  function renderHubsSection(data) {
    const host = app.querySelector("[data-igr-section='hubs']");
    if (!host) return;
    const top = data.hubsByIn.slice(0, 10);
    if (!top.length) {
      host.replaceChildren(el("p", { className: "igr-note", text: "No internal imports were found to rank hub files." }));
      return;
    }
    const rows = top.map((h, idx) =>
      el("tr", null, [
        el("td", { className: "igr-num", text: String(idx + 1) }),
        el("td", { className: "igr-mono", text: h.id }),
        el("td", { className: "igr-num", text: String(h.inDegree) }),
        el("td", { className: "igr-num", text: String(h.outDegree) }),
        el("td", null, [
          el("span", {
            className: h.inCycle ? "igr-badge igr-badge-cycle" : "igr-badge igr-badge-ok",
            text: h.inCycle ? "In cycle" : "OK",
          }),
        ]),
      ])
    );
    host.replaceChildren(
      el("div", { className: "igr-table-wrap" }, [
        el("table", { className: "igr-table" }, [
          el("caption", { className: "sr-only", text: "Top 10 hub files ranked by incoming imports" }),
          el("thead", null, [
            el("tr", null, [
              el("th", { scope: "col", text: "#" }),
              el("th", { scope: "col", text: "File" }),
              el("th", { scope: "col", text: "Imported by (in)" }),
              el("th", { scope: "col", text: "Imports (out)" }),
              el("th", { scope: "col", text: "Status" }),
            ]),
          ]),
          el("tbody", null, rows),
        ]),
      ])
    );
  }

  function renderUnresolvedSection(data) {
    const host = app.querySelector("[data-igr-section='unresolved']");
    if (!host) return;
    const parts = [];

    if (!data.unresolvedImports.length) {
      parts.push(el("p", { className: "igr-ok-box", text: "All scanned relative and alias imports resolved cleanly." }));
    } else {
      const rows = data.unresolvedImports.map((u) => {
        const reasonLabel = u.reason === "dynamic"
          ? "Dynamic (unresolved)"
          : u.reason === "escapes_root"
            ? "Escapes root"
            : u.reason === "alias_not_found"
              ? "Alias not found"
              : "Not found";
        return el("tr", null, [
          el("td", { className: "igr-mono", text: u.source }),
          el("td", { className: "igr-num", text: u.line ? String(u.line) : "-" }),
          el("td", { className: "igr-spec", text: u.specifier }),
          el("td", null, [el("span", { className: "igr-badge igr-badge-warn", text: reasonLabel })]),
        ]);
      });
      parts.push(
        el("div", { className: "igr-table-wrap" }, [
          el("table", { className: "igr-table" }, [
            el("caption", { className: "sr-only", text: "Unresolved and dynamic imports" }),
            el("thead", null, [
              el("tr", null, [
                el("th", { scope: "col", text: "Source file" }),
                el("th", { scope: "col", text: "Line" }),
                el("th", { scope: "col", text: "Import specifier" }),
                el("th", { scope: "col", text: "Reason" }),
              ]),
            ]),
            el("tbody", null, rows),
          ]),
        ])
      );
    }

    if (data.caseCollisions.length > 0) {
      parts.push(el("h3", { className: "igr-subhead", text: "Case-insensitive path collisions (" + data.caseCollisions.length + ")" }));
      parts.push(
        el("div", { className: "igr-table-wrap" }, [
          el("table", { className: "igr-table" }, [
            el("caption", { className: "sr-only", text: "Case-insensitive filename collisions" }),
            el("thead", null, [
              el("tr", null, [
                el("th", { scope: "col", text: "Conflicting paths" }),
              ]),
            ]),
            el("tbody", null, data.caseCollisions.map((c) =>
              el("tr", null, [el("td", { className: "igr-mono", text: c.files.join(" vs ") })])
            )),
          ]),
        ])
      );
    }

    host.replaceChildren.apply(host, parts);
  }

  function renderPackagesSection(data) {
    const host = app.querySelector("[data-igr-section='packages']");
    if (!host) return;
    const top = data.externalPackages.slice(0, 10);
    if (!top.length) {
      host.replaceChildren(el("p", { className: "igr-note", text: "No external package imports were detected." }));
      return;
    }
    const rows = top.map((p, idx) =>
      el("tr", null, [
        el("td", { className: "igr-num", text: String(idx + 1) }),
        el("td", { className: "igr-mono", text: p.name }),
        el("td", { className: "igr-num", text: p.importerCount + (p.importerCount === 1 ? " file" : " files") }),
      ])
    );
    const table = el("div", { className: "igr-table-wrap" }, [
      el("table", { className: "igr-table" }, [
        el("caption", { className: "sr-only", text: "Top 10 external packages imported by the project" }),
        el("thead", null, [
          el("tr", null, [
            el("th", { scope: "col", text: "#" }),
            el("th", { scope: "col", text: "Package" }),
            el("th", { scope: "col", text: "Imported by" }),
          ]),
        ]),
        el("tbody", null, rows),
      ]),
    ]);
    const more = data.externalPackages.length > 10
      ? el("p", { className: "igr-note", text: "Showing top 10 of " + data.externalPackages.length.toLocaleString("en-US") + " external packages. Download JSON for the full list." })
      : null;
    host.replaceChildren(...[table, more].filter(Boolean));
  }

  // Export actions (client-side only, zero persistence, zero network)
  function downloadJson() {
    if (!reportData) return;
    const jsonText = Core.buildJsonExport(reportData);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "import-graph-report.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function revokeLater() {
      URL.revokeObjectURL(url);
    }, 1000);
    setFeedback("Downloaded import-graph-report.json.");
  }

  async function copySummary() {
    if (!reportData) return;
    const text = Core.buildTextSummary(reportData);
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      setFeedback("Clipboard access is unavailable in this browser. Use Download JSON instead.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied plain-text summary to clipboard.");
    } catch (_) {
      setFeedback("Could not copy to clipboard (permission denied). Use Download JSON instead.");
    }
  }

  if (printBtn) {
    printBtn.addEventListener("click", function () {
      window.print();
    });
  }
  if (jsonBtn) {
    jsonBtn.addEventListener("click", function () {
      downloadJson();
    });
  }
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      copySummary();
    });
  }

  // Strict same-origin postMessage handshake with window.opener
  const expectedOrigin = window.location && window.location.origin;

  function requestFromOpener() {
    if (received) {
      stopRetries();
      return;
    }
    if (attempts >= MAX_ATTEMPTS) {
      showEmptyState();
      return;
    }
    if (!expectedOrigin || expectedOrigin === "null") {
      showEmptyState();
      return;
    }
    let openerWin = null;
    try {
      openerWin = window.opener;
      if (!openerWin || openerWin.closed) {
        showEmptyState();
        return;
      }
      openerWin.postMessage({ type: "igv-report-request" }, expectedOrigin);
    } catch (_) {
      showEmptyState();
      return;
    }
    attempts++;
  }

  window.addEventListener("message", function handleOpenerReply(event) {
    if (received) return;
    if (!expectedOrigin || expectedOrigin === "null") return;
    if (event.origin !== expectedOrigin) return;
    if (!window.opener || event.source !== window.opener) return;

    const msg = event.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "igv-report-empty") {
      showEmptyState();
      return;
    }
    if (msg.type !== "igv-report-data") return;

    const validated = Core.validateReportPayload(msg.payload);
    if (!validated) {
      showEmptyState();
      return;
    }

    received = true;
    stopRetries();
    renderReport(validated);
  });

  // Start immediate request and retry for ~3 seconds while opener is ready
  requestFromOpener();
  if (!received && emptyBox && emptyBox.hidden) {
    retryTimer = window.setInterval(requestFromOpener, RETRY_INTERVAL_MS);
  }
})(typeof window !== "undefined" ? window : globalThis);
