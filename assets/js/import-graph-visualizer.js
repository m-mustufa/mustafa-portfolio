(function importGraphVisualizerUI(root) {
  "use strict";

  if (typeof document === "undefined") return;
  const Core = root.ImportGraphCore;
  if (!Core) return;

  const app = document.querySelector("[data-igv-app]");
  if (!app) return;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  // DOM helpers: strictly createElement/createElementNS + textContent/setAttribute (never innerHTML)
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
        else if (k === "disabled") node.disabled = Boolean(v);
        else if (k === "hidden") node.hidden = Boolean(v);
        else if (k === "type") node.type = v;
        else if (k === "value") node.value = String(v);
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

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = attrs[k];
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    return node;
  }

  // Consent-gated analytics: coarse buckets only, never file names/paths/contents/counts.
  function trackUsage(isTrusted, action, resultBucket) {
    if (!isTrusted) return;
    const analytics = root.siteAnalytics;
    if (!analytics || typeof analytics.track !== "function") return;
    analytics.track("tool_used", {
      tool_name: "import_graph_visualizer",
      tool_action: action,
      tool_result: resultBucket,
    });
  }

  // Query elements
  const dropZone = app.querySelector("[data-igv-dropzone]");
  const folderBtn = app.querySelector("[data-igv-pick-folder]");
  const zipBtn = app.querySelector("[data-igv-pick-zip]");
  const sampleBtn = app.querySelector("[data-igv-sample]");
  const folderInput = app.querySelector("[data-igv-folder-input]");
  const zipInput = app.querySelector("[data-igv-zip-input]");
  const browserNote = app.querySelector("[data-igv-browser-note]");

  const loadingBox = app.querySelector("[data-igv-loading]");
  const loadingText = app.querySelector("[data-igv-loading-text]");
  const progressBar = app.querySelector("[data-igv-progress-bar]");
  const cancelBtn = app.querySelector("[data-igv-cancel]");

  const errorBox = app.querySelector("[data-igv-error]");
  const errorTitle = app.querySelector("[data-igv-error-title]");
  const errorMessage = app.querySelector("[data-igv-error-message]");
  const errorRetryBtn = app.querySelector("[data-igv-error-retry]");

  const resultsBox = app.querySelector("[data-igv-results]");
  const liveRegion = app.querySelector("[data-igv-live]");
  const projectMeta = app.querySelector("[data-igv-project-meta]");
  const noticeBox = app.querySelector("[data-igv-notice]");
  const clearBtn = app.querySelector("[data-igv-clear]");

  const exportSvgBtn = app.querySelector("[data-igv-export='svg']");
  const exportPngBtn = app.querySelector("[data-igv-export='png']");
  const exportJsonBtn = app.querySelector("[data-igv-export='json']");
  const exportMermaidBtn = app.querySelector("[data-igv-export='mermaid']");
  const copySummaryBtn = app.querySelector("[data-igv-export='copy']");
  const exportFeedback = app.querySelector("[data-igv-export-feedback]");

  const issueTabs = Array.from(app.querySelectorAll("[data-igv-issue-tab]"));
  const issuePanels = Array.from(app.querySelectorAll("[data-igv-issue-panel]"));

  const searchInput = app.querySelector("[data-igv-search]");
  const searchCount = app.querySelector("[data-igv-search-count]");
  const filterHideTypes = app.querySelector("[data-igv-filter='hideTypeOnly']");
  const filterHideTests = app.querySelector("[data-igv-filter='hideTests']");
  const filterGroupFolder = app.querySelector("[data-igv-filter='groupByFolder']");
  const filterOnlyCycles = app.querySelector("[data-igv-filter='onlyCycles']");

  const viewGraphBtn = app.querySelector("[data-igv-view='graph']");
  const viewTableBtn = app.querySelector("[data-igv-view='table']");
  const graphPanel = app.querySelector("[data-igv-graph-panel]");
  const tablePanel = app.querySelector("[data-igv-table-panel]");

  const zoomInBtn = app.querySelector("[data-igv-zoom='in']");
  const zoomOutBtn = app.querySelector("[data-igv-zoom='out']");
  const zoomFitBtn = app.querySelector("[data-igv-zoom='fit']");
  const resetSelectBtn = app.querySelector("[data-igv-reset-selection]");

  const svgHost = app.querySelector("[data-igv-svg-host]");
  const legendHost = app.querySelector("[data-igv-legend]");
  const inspectorHost = app.querySelector("[data-igv-inspector]");
  const tableBody = app.querySelector("[data-igv-table-body]");
  const sortButtons = Array.from(app.querySelectorAll("[data-igv-sort]"));

  const workerUrl = app.getAttribute("data-worker-src") || "/assets/js/import-graph-worker.js";

  // Application state (memory-only, cleared on Clear or reload)
  const state = {
    worker: null,
    timerId: 0,
    cancelled: false,
    analysis: null,
    fileLayout: null,
    folderGraph: null,
    folderLayout: null,
    currentNodes: [],
    currentEdges: [],
    currentLayout: null,
    selectedId: null,
    activeIssueTab: "cycles",
    activeView: "graph",
    searchQuery: "",
    filters: {
      hideTypeOnly: false,
      hideTests: false,
      groupByFolder: false,
      onlyCycles: false,
    },
    tableSort: { key: "inDegree", dir: "desc" },
    transform: { x: 0, y: 0, scale: 1 },
    svgElement: null,
    viewportGroup: null,
    nodeElements: new Map(),
    edgeElements: [],
    lastUserActionTrusted: false,
    lastActionType: "analyze",
  };

  // Detect browser support for folder picking and native zip decompression
  const supportsFolderPicker = folderInput && ("webkitdirectory" in folderInput);
  if (!supportsFolderPicker && folderBtn) {
    folderBtn.disabled = true;
    if (browserNote) {
      browserNote.hidden = false;
      browserNote.textContent = "Your browser does not support folder selection (webkitdirectory). You can still drop a .zip archive or click Choose .zip.";
    }
  }

  function announce(message) {
    if (liveRegion) liveRegion.textContent = message;
  }

  function stopWorker() {
    if (state.timerId) {
      window.clearTimeout(state.timerId);
      state.timerId = 0;
    }
    if (state.worker) {
      try { state.worker.terminate(); } catch (_) {}
      state.worker = null;
    }
  }

  function showIdle() {
    if (loadingBox) loadingBox.hidden = true;
    if (errorBox) errorBox.hidden = true;
    if (resultsBox) resultsBox.hidden = true;
    if (dropZone) dropZone.hidden = false;
  }

  function showLoading(message, percent) {
    if (dropZone) dropZone.hidden = true;
    if (errorBox) errorBox.hidden = true;
    if (resultsBox) resultsBox.hidden = true;
    if (loadingBox) loadingBox.hidden = false;
    if (loadingText) loadingText.textContent = message || "Analyzing project...";
    if (progressBar) {
      const pct = Math.max(4, Math.min(100, Math.round(percent || 8)));
      progressBar.style.width = pct + "%";
    }
    announce(message || "Analyzing project...");
  }

  function showError(title, message) {
    stopWorker();
    if (loadingBox) loadingBox.hidden = true;
    if (resultsBox) resultsBox.hidden = true;
    if (dropZone) dropZone.hidden = false;
    if (errorBox) errorBox.hidden = false;
    if (errorTitle) errorTitle.textContent = title || "Could not analyze project";
    if (errorMessage) errorMessage.textContent = message || "Please try a smaller folder or a valid .zip archive.";
    announce(message || "Could not analyze project.");
    trackUsage(state.lastUserActionTrusted, state.lastActionType, "error");
  }

  function clearAllData(userInitiated) {
    stopWorker();
    state.cancelled = true;
    state.analysis = null;
    state.fileLayout = null;
    state.folderGraph = null;
    state.folderLayout = null;
    state.currentNodes = [];
    state.currentEdges = [];
    state.currentLayout = null;
    state.selectedId = null;
    state.searchQuery = "";
    state.filters = { hideTypeOnly: false, hideTests: false, groupByFolder: false, onlyCycles: false };
    state.nodeElements.clear();
    state.edgeElements = [];
    state.svgElement = null;
    state.viewportGroup = null;

    if (folderInput) folderInput.value = "";
    if (zipInput) zipInput.value = "";
    if (searchInput) searchInput.value = "";
    if (filterHideTypes) filterHideTypes.checked = false;
    if (filterHideTests) filterHideTests.checked = false;
    if (filterGroupFolder) filterGroupFolder.checked = false;
    if (filterOnlyCycles) filterOnlyCycles.checked = false;
    if (svgHost) svgHost.replaceChildren();
    if (legendHost) legendHost.replaceChildren();
    if (inspectorHost) inspectorHost.replaceChildren();
    if (tableBody) tableBody.replaceChildren();
    if (exportFeedback) exportFeedback.textContent = "";
    if (noticeBox) { noticeBox.hidden = true; noticeBox.replaceChildren(); }

    showIdle();
    if (userInitiated) {
      announce("Project cleared from browser memory.");
      if (folderBtn && !folderBtn.disabled) folderBtn.focus();
      else if (zipBtn) zipBtn.focus();
    }
  }

  // =========================================================================
  // File reading helpers (FileList + DataTransferItem.webkitGetAsEntry)
  // =========================================================================
  async function readFileListEntries(fileList) {
    const rawArr = Array.from(fileList || []);
    if (rawArr.length === 0) {
      throw Core.makeError("EMPTY_INPUT", "No files were selected.");
    }
    const collected = [];
    let totalBytes = 0;
    let scannedCount = 0;

    for (let i = 0; i < rawArr.length; i++) {
      if (state.cancelled) return null;
      const file = rawArr[i];
      const relPath = file.webkitRelativePath || file.name || "";
      if (!relPath) continue;
      if (Core.shouldIgnorePath(relPath)) continue;
      const isCfg = Core.isConfigFilePath(relPath);
      const isSrc = !isCfg && Core.isSupportedSourcePath(relPath);
      if (!isCfg && !isSrc) continue;

      if (file.size > Core.LIMITS.MAX_FILE_BYTES) {
        throw Core.makeError(
          "LIMIT_FILE_SIZE",
          "A source file exceeds the 1.5 MB per-file limit: " + Core.sanitizeDisplayText(relPath, 80)
        );
      }
      totalBytes += file.size;
      if (totalBytes > Core.LIMITS.MAX_TOTAL_BYTES) {
        throw Core.makeError(
          "LIMIT_TOTAL_SIZE",
          "Selected files exceed the 60 MB total read limit. Try a smaller subfolder."
        );
      }
      if (isSrc) {
        scannedCount++;
        if (scannedCount > Core.LIMITS.MAX_FILES) {
          throw Core.makeError(
            "LIMIT_FILES",
            "Selected folder exceeds the 5,000 file limit. Try choosing a single package or subfolder."
          );
        }
      }

      if ((i & 15) === 0) {
        showLoading("Reading local files (" + collected.length + " queued)...", 10 + Math.min(35, (i / Math.max(1, rawArr.length)) * 35));
      }
      const text = await file.text();
      collected.push({ path: relPath, text, bytes: file.size });
    }

    if (collected.length === 0) {
      throw Core.makeError(
        "NO_SUPPORTED_FILES",
        "No supported JavaScript or TypeScript files (.js, .ts, .jsx, .tsx, .mjs, .cjs, .vue, .svelte, .astro) were found in that folder."
      );
    }
    return collected;
  }

  function readDirectoryEntriesBatch(dirReader) {
    return new Promise(function (resolve, reject) {
      dirReader.readEntries(resolve, reject);
    });
  }

  function readEntryFile(fileEntry) {
    return new Promise(function (resolve, reject) {
      fileEntry.file(resolve, reject);
    });
  }

  // Iterative directory traversal (never recursive) for dropped folders
  async function readDroppedItems(dataTransfer) {
    const items = dataTransfer && dataTransfer.items ? Array.from(dataTransfer.items) : [];
    const entries = [];
    for (let i = 0; i < items.length; i++) {
      if (typeof items[i].webkitGetAsEntry === "function") {
        const entry = items[i].webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
    }

    // Fallback to dataTransfer.files if webkitGetAsEntry is unavailable
    if (entries.length === 0) {
      const files = dataTransfer && dataTransfer.files ? Array.from(dataTransfer.files) : [];
      if (files.length === 0) {
        throw Core.makeError("EMPTY_INPUT", "Nothing readable was dropped. Drop a folder or a .zip file.");
      }
      if (files.length === 1 && files[0].name.toLowerCase().endsWith(".zip")) {
        return { kind: "zip", file: files[0] };
      }
      const read = await readFileListEntries(files);
      return { kind: "files", files: read };
    }

    // Single .zip file dropped
    if (entries.length === 1 && entries[0].isFile && entries[0].name.toLowerCase().endsWith(".zip")) {
      const zipFile = await readEntryFile(entries[0]);
      return { kind: "zip", file: zipFile };
    }

    // Iterative BFS queue over dropped entries
    const queue = entries.map((e) => ({ entry: e, prefix: "" }));
    const collected = [];
    let totalBytes = 0;
    let scannedCount = 0;
    let visitedEntries = 0;
    const MAX_VISITED = 40000;

    while (queue.length > 0) {
      if (state.cancelled) return null;
      const item = queue.shift();
      const entry = item.entry;
      const relPath = item.prefix ? (item.prefix + "/" + entry.name) : entry.name;
      visitedEntries++;
      if (visitedEntries > MAX_VISITED) {
        throw Core.makeError("LIMIT_FILES", "This folder tree is too large. Try dropping a subfolder such as src/.");
      }

      if (entry.isDirectory) {
        if (Core.shouldIgnorePath(relPath + "/placeholder.js")) continue;
        const reader = entry.createReader();
        while (true) {
          if (state.cancelled) return null;
          let batch;
          try {
            batch = await readDirectoryEntriesBatch(reader);
          } catch (_) {
            break;
          }
          if (!batch || batch.length === 0) break;
          for (let b = 0; b < batch.length; b++) {
            queue.push({ entry: batch[b], prefix: relPath });
          }
        }
      } else if (entry.isFile) {
        if (Core.shouldIgnorePath(relPath)) continue;
        const isCfg = Core.isConfigFilePath(relPath);
        const isSrc = !isCfg && Core.isSupportedSourcePath(relPath);
        if (!isCfg && !isSrc) continue;

        let fileObj;
        try {
          fileObj = await readEntryFile(entry);
        } catch (_) {
          continue;
        }
        if (fileObj.size > Core.LIMITS.MAX_FILE_BYTES) {
          throw Core.makeError(
            "LIMIT_FILE_SIZE",
            "A source file exceeds the 1.5 MB per-file limit: " + Core.sanitizeDisplayText(relPath, 80)
          );
        }
        totalBytes += fileObj.size;
        if (totalBytes > Core.LIMITS.MAX_TOTAL_BYTES) {
          throw Core.makeError(
            "LIMIT_TOTAL_SIZE",
            "Dropped files exceed the 60 MB total read limit. Try a smaller subfolder."
          );
        }
        if (isSrc) {
          scannedCount++;
          if (scannedCount > Core.LIMITS.MAX_FILES) {
            throw Core.makeError(
              "LIMIT_FILES",
              "Dropped folder exceeds the 5,000 file limit. Try dropping a single package or subfolder."
            );
          }
        }
        if ((collected.length & 15) === 0) {
          showLoading("Reading dropped files (" + collected.length + " queued)...", 12 + Math.min(35, collected.length / 20));
        }
        const text = await fileObj.text();
        collected.push({ path: relPath, text, bytes: fileObj.size });
      }
    }

    if (collected.length === 0) {
      throw Core.makeError(
        "NO_SUPPORTED_FILES",
        "No supported JavaScript or TypeScript files were found in the dropped folder."
      );
    }
    return { kind: "files", files: collected };
  }

  // =========================================================================
  // Worker execution with strict 20 s time budget
  // =========================================================================
  function runAnalysisInWorker(payload, transferables, projectLabel) {
    stopWorker();
    state.cancelled = false;
    showLoading("Starting analysis...", 45);

    if (typeof Worker === "undefined") {
      runAnalysisFallback(payload, projectLabel);
      return;
    }

    let worker;
    try {
      worker = new Worker(workerUrl);
    } catch (_) {
      runAnalysisFallback(payload, projectLabel);
      return;
    }

    state.worker = worker;
    state.timerId = window.setTimeout(function handleTimeBudgetExceeded() {
      stopWorker();
      showError(
        "Project too large",
        "Project too large, try a sub folder. Analysis stopped after 20 seconds to keep your browser responsive."
      );
    }, Core.LIMITS.TIME_BUDGET_MS);

    worker.onmessage = function handleWorkerMessage(event) {
      const msg = event && event.data ? event.data : {};
      if (msg.type === "progress") {
        const pct = msg.total > 0 ? 45 + Math.round((msg.current / msg.total) * 50) : 55;
        showLoading(msg.message || "Analyzing...", pct);
        return;
      }
      if (msg.type === "result") {
        stopWorker();
        onAnalysisComplete(msg, projectLabel);
        return;
      }
      if (msg.type === "error") {
        stopWorker();
        showError(errorTitleForCode(msg.code), msg.message);
      }
    };

    worker.onerror = function handleWorkerError() {
      stopWorker();
      showError(
        "Worker could not finish",
        "The background analyzer stopped unexpectedly. Try a smaller subfolder or reload the page."
      );
    };

    payload.reducedMotion = Boolean(reducedMotionQuery.matches);
    try {
      if (transferables && transferables.length) {
        worker.postMessage(payload, transferables);
      } else {
        worker.postMessage(payload);
      }
    } catch (_) {
      stopWorker();
      showError("Could not send files to analyzer", "Please try again with a smaller folder or .zip file.");
    }
  }

  async function runAnalysisFallback(payload, projectLabel) {
    try {
      let files = payload.files;
      if (payload.type === "analyze-zip") {
        const zr = await Core.readZip(payload.buffer, {
          shouldInclude: function (p) {
            return !Core.shouldIgnorePath(p) && (Core.isSupportedSourcePath(p) || Core.isConfigFilePath(p));
          },
        });
        if (!zr.files.length) {
          throw Core.makeError(
            zr.entryCount === 0 ? "EMPTY_INPUT" : "NO_SUPPORTED_FILES",
            zr.entryCount === 0 ? "This zip archive is empty." : "No supported JavaScript or TypeScript files were found in this zip."
          );
        }
        files = zr.files;
      }
      const analysis = Core.analyzeProject(files, {});
      const folderGraph = Core.buildFolderGraph(analysis, {});
      const folderLayout = Core.computeLayout(folderGraph.nodes, folderGraph.edges, {
        width: 960,
        height: 620,
        reducedMotion: Boolean(reducedMotionQuery.matches),
      });
      const fileLayout = analysis.autoFolderMode
        ? null
        : Core.computeLayout(analysis.nodes, analysis.edges, {
            width: 960,
            height: 620,
            reducedMotion: Boolean(reducedMotionQuery.matches),
          });
      onAnalysisComplete({ analysis, fileLayout, folderGraph, folderLayout }, projectLabel);
    } catch (err) {
      const code = err && err.code ? err.code : "ERROR";
      const message = err && err.code && err.message ? err.message : "Could not analyze this project.";
      showError(errorTitleForCode(code), message);
    }
  }

  function errorTitleForCode(code) {
    const map = {
      EMPTY_INPUT: "No files found",
      NO_SUPPORTED_FILES: "No JS or TS files found",
      LIMIT_FILES: "Too many files",
      LIMIT_FILE_SIZE: "File too large",
      LIMIT_TOTAL_SIZE: "Project too large",
      LIMIT_TIME: "Project too large",
      ZIP_UNSUPPORTED: "Zip decompression unsupported",
      ZIP_ENCRYPTED: "Encrypted zip not supported",
      ZIP_64: "ZIP64 archive not supported",
      ZIP_MULTI_DISK: "Multi-disk zip not supported",
      ZIP_BAD_PATH: "Unsafe path in zip archive",
      ZIP_DUPLICATE_PATH: "Duplicate paths in zip archive",
      ZIP_BOMB: "Unsafe zip compression ratio",
      ZIP_TOO_MANY_ENTRIES: "Too many entries in zip",
      ZIP_ENTRY_TOO_LARGE: "Zip entry too large",
      ZIP_TOTAL_TOO_LARGE: "Zip archive too large",
      ZIP_SIZE_MISMATCH: "Corrupt zip entry size",
      ZIP_CORRUPT: "Corrupt or invalid zip file",
    };
    return map[code] || "Could not analyze project";
  }

  function onAnalysisComplete(result, projectLabel) {
    state.analysis = result.analysis;
    state.fileLayout = result.fileLayout;
    state.folderGraph = result.folderGraph;
    state.folderLayout = result.folderLayout;
    state.selectedId = null;
    state.searchQuery = "";
    state.filters = {
      hideTypeOnly: false,
      hideTests: false,
      groupByFolder: Boolean(result.analysis.autoFolderMode),
      onlyCycles: false,
    };

    if (searchInput) searchInput.value = "";
    if (filterHideTypes) filterHideTypes.checked = false;
    if (filterHideTests) filterHideTests.checked = false;
    if (filterGroupFolder) filterGroupFolder.checked = state.filters.groupByFolder;
    if (filterOnlyCycles) filterOnlyCycles.checked = false;
    if (exportFeedback) exportFeedback.textContent = "";

    if (loadingBox) loadingBox.hidden = true;
    if (errorBox) errorBox.hidden = true;
    if (dropZone) dropZone.hidden = true;
    if (resultsBox) resultsBox.hidden = false;

    if (projectMeta) {
      const s = state.analysis.summary;
      projectMeta.textContent =
        Core.sanitizeDisplayText(projectLabel || "Analyzed project", 60) +
        " · " + s.filesScanned.toLocaleString("en-US") + " files scanned in " +
        (s.durationMs < 1000 ? s.durationMs + " ms" : (s.durationMs / 1000).toFixed(1) + " s");
    }

    renderNotices();
    renderSummaryCards();
    renderIssuesPanel();
    rebuildVisibleGraph();
    renderTable();
    renderInspector();

    const s = state.analysis.summary;
    const bucket = s.circularDependencies > 0 ? "cycles_found" : "ok";
    trackUsage(state.lastUserActionTrusted, state.lastActionType, bucket);
    announce(
      "Analysis complete: " + s.filesScanned + " files scanned, " +
      s.importsFound + " imports found, " +
      s.circularDependencies + " circular dependencies."
    );
  }

  // =========================================================================
  // Rendering: Notices, Summary Cards, Issues Panel
  // =========================================================================
  function renderNotices() {
    if (!noticeBox || !state.analysis) return;
    const msgs = [];
    if (state.analysis.warnings && state.analysis.warnings.length) {
      for (let i = 0; i < state.analysis.warnings.length; i++) {
        msgs.push(state.analysis.warnings[i]);
      }
    }
    const sk = state.analysis.skipped || {};
    const skippedParts = [];
    if (sk.minified) skippedParts.push(sk.minified + " minified/bundled");
    if (sk.binary) skippedParts.push(sk.binary + " binary");
    if (skippedParts.length) {
      msgs.push("Skipped " + skippedParts.join(" and ") + " files automatically.");
    }
    if (msgs.length === 0) {
      noticeBox.hidden = true;
      noticeBox.replaceChildren();
      return;
    }
    noticeBox.hidden = false;
    noticeBox.replaceChildren(
      el("ul", { className: "igv-notice-list" }, msgs.map((m) => el("li", { text: m })))
    );
  }

  function renderSummaryCards() {
    const s = state.analysis.summary;
    const map = {
      filesScanned: s.filesScanned.toLocaleString("en-US"),
      importsFound: s.importsFound.toLocaleString("en-US"),
      circularDependencies: s.circularDependencies.toLocaleString("en-US"),
      unusedFiles: s.unusedFiles.toLocaleString("en-US"),
      externalPackages: s.externalPackages.toLocaleString("en-US"),
    };
    Object.keys(map).forEach((key) => {
      const target = app.querySelector("[data-igv-stat='" + key + "']");
      if (target) target.textContent = map[key];
    });
    const cycleCard = app.querySelector("[data-igv-card='cycles']");
    if (cycleCard) {
      cycleCard.classList.toggle("is-alert", s.circularDependencies > 0);
      cycleCard.classList.toggle("is-clean", s.circularDependencies === 0);
    }
  }

  function setIssueTab(tabId) {
    state.activeIssueTab = tabId;
    issueTabs.forEach((btn) => {
      const active = btn.getAttribute("data-igv-issue-tab") === tabId;
      btn.setAttribute("aria-selected", String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    issuePanels.forEach((panel) => {
      panel.hidden = panel.getAttribute("data-igv-issue-panel") !== tabId;
    });
  }

  function makeFileJumpButton(fileId, extraLabel) {
    const btn = el("button", {
      type: "button",
      className: "igv-file-chip",
      title: Core.sanitizeDisplayText(fileId, Core.LIMITS.MAX_DISPLAY_NAME_LEN),
    }, [
      el("span", { className: "igv-file-chip-name", text: Core.sanitizeDisplayText(fileId, 72) }),
      extraLabel ? el("span", { className: "igv-file-chip-meta", text: extraLabel }) : null,
    ]);
    btn.addEventListener("click", function () {
      focusNodeFromIssue(fileId);
    });
    return btn;
  }

  function renderIssuesPanel() {
    const a = state.analysis;
    if (!a) return;

    // Tab badge counts
    const counts = {
      cycles: a.summary.circularDependencies,
      unused: a.unusedFiles.length,
      hubs: a.hubsByIn.length,
      unresolved: a.unresolvedImports.length + a.caseCollisions.length,
    };
    issueTabs.forEach((btn) => {
      const id = btn.getAttribute("data-igv-issue-tab");
      const badge = btn.querySelector("[data-igv-tab-count]");
      if (badge) badge.textContent = String(counts[id] || 0);
    });

    // 1. Cycles panel
    const cyclesPanel = app.querySelector("[data-igv-issue-panel='cycles']");
    if (cyclesPanel) {
      const intro = el("p", {
        className: "igv-issue-explain",
        text: "Circular dependencies happen when files import each other in a loop. Why it matters: loops can cause undefined imports at runtime and make code harder to test or tree-shake. How to fix: extract the shared code or types into a third file that both modules import.",
      });
      if (a.cycles.length === 0) {
        cyclesPanel.replaceChildren(
          intro,
          el("p", { className: "igv-issue-ok", text: "No circular dependencies were found across the scanned files." })
        );
      } else {
        const list = el("ol", { className: "igv-cycle-list" }, a.cycles.map((cycle, idx) => {
          const isSelf = cycle.length === 2 && cycle[0] === cycle[1];
          const pathNodes = [];
          const displaySteps = cycle.length > 16
            ? cycle.slice(0, 8).concat(["... " + (cycle.length - 12) + " files ..."], cycle.slice(-4))
            : cycle;
          for (let i = 0; i < displaySteps.length; i++) {
            const step = displaySteps[i];
            if (i > 0) pathNodes.push(el("span", { className: "igv-cycle-arrow", "aria-hidden": "true", text: "->" }));
            if (step.startsWith("... ")) {
              pathNodes.push(el("span", { className: "igv-cycle-ellipsis", text: step }));
            } else {
              pathNodes.push(makeFileJumpButton(step));
            }
          }
          return el("li", { className: "igv-cycle-item" }, [
            el("div", { className: "igv-cycle-head" }, [
              el("strong", { text: isSelf ? "Self-import #" + (idx + 1) : "Cycle #" + (idx + 1) + " (" + (cycle.length - 1) + " files)" }),
            ]),
            el("div", { className: "igv-cycle-path" }, pathNodes),
          ]);
        }));
        const overflow = a.cyclesOverflow > 0
          ? el("p", { className: "igv-issue-more", text: "and " + a.cyclesOverflow.toLocaleString("en-US") + " more circular dependencies not listed." })
          : null;
        cyclesPanel.replaceChildren(intro, list, overflow);
      }
    }

    // 2. Unused files panel
    const unusedPanel = app.querySelector("[data-igv-issue-panel='unused']");
    if (unusedPanel) {
      const intro = el("p", {
        className: "igv-issue-explain",
        text: "Unused-file candidates have zero incoming imports from the scanned files. Why it matters: dead modules slow down onboarding and clutter refactors. How to fix: verify the file is not loaded by your framework router, build config or runtime script, then remove it if it is truly obsolete.",
      });
      if (a.unusedFiles.length === 0) {
        unusedPanel.replaceChildren(
          intro,
          el("p", { className: "igv-issue-ok", text: "Every scanned file is imported by at least one other file." })
        );
      } else {
        const shown = a.unusedFiles.slice(0, 60);
        const list = el("ul", { className: "igv-issue-list" }, shown.map((u) => {
          const badge = u.isLikelyEntryPoint
            ? el("span", { className: "igv-badge igv-badge-entry", text: "Possible entry point (" + u.entryReason + ")" })
            : el("span", { className: "igv-badge igv-badge-unused", text: "Unused candidate" });
          return el("li", { className: "igv-issue-row" }, [
            makeFileJumpButton(u.id, u.outDegree + " out"),
            badge,
          ]);
        }));
        const more = a.unusedFiles.length > shown.length
          ? el("p", { className: "igv-issue-more", text: "and " + (a.unusedFiles.length - shown.length) + " more files with zero incoming imports (see Table view for all)." })
          : null;
        unusedPanel.replaceChildren(intro, list, more);
      }
    }

    // 3. Biggest hubs panel
    const hubsPanel = app.querySelector("[data-igv-issue-panel='hubs']");
    if (hubsPanel) {
      const intro = el("p", {
        className: "igv-issue-explain",
        text: "Hub files sit at the center of your codebase with many incoming or outgoing imports. Why it matters: a small change in a heavy hub ripples across many modules and slows builds. How to fix: split oversized utility barrels into focused modules with smaller public surfaces.",
      });
      const inCol = el("div", { className: "igv-hub-col" }, [
        el("h4", { text: "Most imported files (incoming)" }),
        a.hubsByIn.length === 0
          ? el("p", { className: "igv-muted-note", text: "No internal imports found." })
          : el("ol", { className: "igv-hub-list" }, a.hubsByIn.slice(0, 10).map((h) =>
              el("li", null, [makeFileJumpButton(h.id, h.inDegree + " in · " + h.outDegree + " out")])
            )),
      ]);
      const outCol = el("div", { className: "igv-hub-col" }, [
        el("h4", { text: "Files with most imports (outgoing)" }),
        a.hubsByOut.length === 0
          ? el("p", { className: "igv-muted-note", text: "No outgoing internal imports found." })
          : el("ol", { className: "igv-hub-list" }, a.hubsByOut.slice(0, 10).map((h) =>
              el("li", null, [makeFileJumpButton(h.id, h.outDegree + " out · " + h.inDegree + " in")])
            )),
      ]);
      hubsPanel.replaceChildren(intro, el("div", { className: "igv-hub-grid" }, [inCol, outCol]));
    }

    // 4. Unresolved imports & External packages panel
    const unresolvedPanel = app.querySelector("[data-igv-issue-panel='unresolved']");
    if (unresolvedPanel) {
      const intro = el("p", {
        className: "igv-issue-explain",
        text: "Unresolved imports could not be matched to a scanned file (missing path, custom bundler alias or dynamic expression). Why it matters: broken relative paths fail builds, and dynamic expressions hide dependencies from static tools. How to fix: include tsconfig.json/jsconfig.json or replace dynamic paths with explicit imports where possible.",
      });
      const sections = [intro];

      if (a.caseCollisions.length > 0) {
        sections.push(el("h4", { className: "igv-subhead", text: "Case-insensitive path collisions (" + a.caseCollisions.length + ")" }));
        sections.push(el("ul", { className: "igv-issue-list" }, a.caseCollisions.slice(0, 20).map((c) =>
          el("li", { className: "igv-issue-row" }, [
            el("span", { text: c.files.map((f) => Core.sanitizeDisplayText(f, 60)).join(" vs ") }),
            el("span", { className: "igv-badge igv-badge-warn", text: "Case collision" }),
          ])
        )));
      }

      sections.push(el("h4", { className: "igv-subhead", text: "Unresolved and dynamic imports (" + a.unresolvedImports.length + ")" }));
      if (a.unresolvedImports.length === 0) {
        sections.push(el("p", { className: "igv-issue-ok", text: "All scanned relative and alias imports resolved cleanly." }));
      } else {
        sections.push(el("ul", { className: "igv-issue-list" }, a.unresolvedImports.slice(0, 30).map((u) => {
          const reasonLabel = u.reason === "dynamic"
            ? "Dynamic (unresolved)"
            : u.reason === "escapes_root"
              ? "Escapes project root"
              : u.reason === "alias_not_found"
                ? "Alias not found"
                : "Not found";
          return el("li", { className: "igv-issue-row" }, [
            el("div", { className: "igv-unresolved-item" }, [
              makeFileJumpButton(u.source, "line " + u.line),
              el("code", { className: "igv-spec-code", text: Core.sanitizeDisplayText(u.specifier, 80) }),
            ]),
            el("span", { className: "igv-badge igv-badge-warn", text: reasonLabel }),
          ]);
        })));
      }

      sections.push(el("h4", { className: "igv-subhead", text: "Top external packages (" + a.externalPackages.length + ")" }));
      if (a.externalPackages.length === 0) {
        sections.push(el("p", { className: "igv-muted-note", text: "No bare package imports detected." }));
      } else {
        sections.push(el("ul", { className: "igv-pkg-list" }, a.externalPackages.slice(0, 24).map((p) =>
          el("li", { className: "igv-pkg-pill" }, [
            el("code", { text: p.displayName }),
            el("span", { text: p.importerCount + (p.importerCount === 1 ? " file" : " files") }),
          ])
        )));
      }

      unresolvedPanel.replaceChildren.apply(unresolvedPanel, sections);
    }

    // Default to cycles tab if cycles exist, otherwise hubs
    setIssueTab(a.cycles.length > 0 ? "cycles" : (a.unusedFiles.length > 0 ? "unused" : "hubs"));
  }

  // =========================================================================
  // Graph filtering & SVG rendering
  // =========================================================================
  function getFilteredGraph() {
    const a = state.analysis;
    if (!a) return { nodes: [], edges: [], layout: { width: 960, height: 620, positions: {} } };

    if (state.filters.groupByFolder) {
      const noSubFilters = !state.filters.hideTypeOnly && !state.filters.hideTests && !state.filters.onlyCycles;
      if (noSubFilters && state.folderGraph && state.folderLayout) {
        return { nodes: state.folderGraph.nodes, edges: state.folderGraph.edges, layout: state.folderLayout };
      }
      const fg = Core.buildFolderGraph(a, state.filters);
      const fl = Core.computeLayout(fg.nodes, fg.edges, {
        width: 960,
        height: 620,
        reducedMotion: Boolean(reducedMotionQuery.matches),
      });
      return { nodes: fg.nodes, edges: fg.edges, layout: fl };
    }

    const filteredNodes = a.nodes.filter((n) => {
      if (state.filters.hideTests && n.isTestOrConfig) return false;
      if (state.filters.onlyCycles && !n.inCycle) return false;
      return true;
    });
    const nodeSet = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = a.edges.filter((e) => {
      if (state.filters.hideTypeOnly && e.isTypeOnly) return false;
      if (state.filters.onlyCycles && !e.isCycle) return false;
      return nodeSet.has(e.source) && nodeSet.has(e.target);
    });

    // If user unchecked "Group by folder" on a huge project, cap file render to avoid freezing DOM
    let renderNodes = filteredNodes;
    let renderEdges = filteredEdges;
    if (renderNodes.length > Core.LIMITS.MAX_NODES_RENDER) {
      renderNodes = filteredNodes
        .slice()
        .sort((x, y) => (Number(y.inCycle) - Number(x.inCycle)) || (y.inDegree - x.inDegree))
        .slice(0, Core.LIMITS.MAX_NODES_RENDER);
      const capSet = new Set(renderNodes.map((n) => n.id));
      renderEdges = filteredEdges.filter((e) => capSet.has(e.source) && capSet.has(e.target));
    }

    const canReuseInitial = !state.filters.hideTests && !state.filters.onlyCycles && state.fileLayout && renderNodes.length === a.nodes.length;
    const layout = canReuseInitial
      ? state.fileLayout
      : Core.computeLayout(renderNodes, renderEdges, {
          width: 960,
          height: 620,
          reducedMotion: Boolean(reducedMotionQuery.matches),
        });

    return { nodes: renderNodes, edges: renderEdges, layout };
  }

  function rebuildVisibleGraph() {
    const g = getFilteredGraph();
    state.currentNodes = g.nodes;
    state.currentEdges = g.edges;
    state.currentLayout = g.layout;

    if (state.selectedId && !g.nodes.some((n) => n.id === state.selectedId)) {
      state.selectedId = null;
    }

    renderSvgGraph();
    renderLegend();
    applySelectionAndSearchHighlights();
    renderTable();
    renderInspector();
  }

  function renderLegend() {
    if (!legendHost || !state.analysis) return;
    const items = [];
    const seenFolders = new Map();
    for (let i = 0; i < state.currentNodes.length; i++) {
      const n = state.currentNodes[i];
      if (!seenFolders.has(n.folder)) seenFolders.set(n.folder, n.color);
    }
    seenFolders.forEach((color, folder) => {
      if (items.length >= 10) return;
      const dot = el("span", { className: "igv-legend-dot", "aria-hidden": "true" });
      dot.style.backgroundColor = color;
      items.push(el("span", { className: "igv-legend-item" }, [dot, el("span", { text: Core.sanitizeDisplayText(folder, 28) })]));
    });
    items.push(el("span", { className: "igv-legend-item" }, [
      el("span", { className: "igv-legend-ring-cycle", "aria-hidden": "true" }),
      el("span", { text: "In cycle (double ring)" }),
    ]));
    items.push(el("span", { className: "igv-legend-item" }, [
      el("span", { className: "igv-legend-ring-unused", "aria-hidden": "true" }),
      el("span", { text: "Unused (dashed)" }),
    ]));
    items.push(el("span", { className: "igv-legend-item" }, [
      el("span", { className: "igv-legend-note", text: "Node size = incoming importers" }),
    ]));
    legendHost.replaceChildren.apply(legendHost, items);
  }

  function applyTransform() {
    if (!state.viewportGroup) return;
    const t = state.transform;
    state.viewportGroup.setAttribute("transform", "translate(" + t.x.toFixed(1) + " " + t.y.toFixed(1) + ") scale(" + t.scale.toFixed(3) + ")");
  }

  function fitGraph() {
    state.transform = { x: 0, y: 0, scale: 1 };
    applyTransform();
  }

  function zoomBy(factor, centerX, centerY) {
    const svg = state.svgElement;
    if (!svg) return;
    const oldScale = state.transform.scale;
    const nextScale = Math.max(0.25, Math.min(4, oldScale * factor));
    if (nextScale === oldScale) return;
    const w = (state.currentLayout && state.currentLayout.width) || 960;
    const h = (state.currentLayout && state.currentLayout.height) || 620;
    const cx = typeof centerX === "number" ? centerX : w / 2;
    const cy = typeof centerY === "number" ? centerY : h / 2;
    const ratio = nextScale / oldScale;
    state.transform.x = cx - (cx - state.transform.x) * ratio;
    state.transform.y = cy - (cy - state.transform.y) * ratio;
    state.transform.scale = nextScale;
    applyTransform();
  }

  function renderSvgGraph() {
    if (!svgHost) return;
    state.nodeElements.clear();
    state.edgeElements = [];

    if (!state.currentNodes.length) {
      svgHost.replaceChildren(
        el("p", { className: "igv-empty-graph", text: "No files match the active filters. Try turning off a filter above." })
      );
      state.svgElement = null;
      state.viewportGroup = null;
      return;
    }

    const layout = state.currentLayout;
    const width = layout.width || 960;
    const height = layout.height || 620;
    const positions = layout.positions || {};

    const svg = svgEl("svg", {
      class: "igv-svg",
      viewBox: "0 0 " + width + " " + height,
      role: "group",
      "aria-label": "Interactive import dependency graph. Use Tab and Enter to inspect files, or switch to Table view.",
    });

    const defs = svgEl("defs");
    const markerNormal = svgEl("marker", {
      id: "igv-live-arrow",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "5.5",
      markerHeight: "5.5",
      orient: "auto-start-reverse",
    });
    markerNormal.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#6f9aac" }));

    const markerCycle = svgEl("marker", {
      id: "igv-live-arrow-cycle",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "6",
      markerHeight: "6",
      orient: "auto-start-reverse",
    });
    markerCycle.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#ff7a7a" }));

    defs.appendChild(markerNormal);
    defs.appendChild(markerCycle);
    svg.appendChild(defs);

    const vp = svgEl("g", { class: "igv-viewport" });
    const edgesGroup = svgEl("g", { class: "igv-edges" });
    const nodesGroup = svgEl("g", { class: "igv-nodes" });

    for (let i = 0; i < state.currentEdges.length; i++) {
      const e = state.currentEdges[i];
      const p1 = positions[e.source];
      const p2 = positions[e.target];
      if (!p1 || !p2) continue;
      let edgeEl;
      if (e.source === e.target) {
        const r = p1.r || 10;
        const d = "M " + (p1.x + r) + " " + p1.y + " C " + (p1.x + r + 26) + " " + (p1.y - 26) + ", " + (p1.x - r) + " " + (p1.y - 32) + ", " + p1.x + " " + (p1.y - r);
        edgeEl = svgEl("path", {
          d,
          fill: "none",
          class: "igv-edge is-cycle",
          "marker-end": "url(#igv-live-arrow-cycle)",
        });
      } else {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const r1 = (p1.r || 10) + 2;
        const r2 = (p2.r || 10) + 5;
        if (dist <= r1 + r2) continue;
        const x1 = p1.x + (dx / dist) * r1;
        const y1 = p1.y + (dy / dist) * r1;
        const x2 = p2.x - (dx / dist) * r2;
        const y2 = p2.y - (dy / dist) * r2;
        const cls = "igv-edge" + (e.isCycle ? " is-cycle" : "") + (e.isTypeOnly ? " is-type-only" : "");
        edgeEl = svgEl("line", {
          x1: x1.toFixed(1),
          y1: y1.toFixed(1),
          x2: x2.toFixed(1),
          y2: y2.toFixed(1),
          class: cls,
          "marker-end": e.isCycle ? "url(#igv-live-arrow-cycle)" : "url(#igv-live-arrow)",
        });
      }
      edgesGroup.appendChild(edgeEl);
      state.edgeElements.push({ edge: e, el: edgeEl });
    }

    for (let i = 0; i < state.currentNodes.length; i++) {
      const n = state.currentNodes[i];
      const p = positions[n.id];
      if (!p) continue;
      const r = p.r || 10;
      const statusText = n.inCycle
        ? "in circular dependency"
        : (n.isUnused ? (n.isLikelyEntryPoint ? "possible entry point" : "unused candidate") : "connected");
      const ariaLabel = Core.sanitizeDisplayText(n.id, 90) +
        ", " + n.inDegree + " importers, " + n.outDegree + " imports, " + statusText;

      const g = svgEl("g", {
        class: "igv-node" + (n.inCycle ? " is-cycle" : "") + (n.isUnused ? " is-unused" : ""),
        transform: "translate(" + p.x + " " + p.y + ")",
        tabindex: "0",
        role: "button",
        "aria-label": ariaLabel,
        "aria-pressed": String(state.selectedId === n.id),
      });

      const titleTag = svgEl("title");
      titleTag.textContent = Core.sanitizeDisplayText(n.id, 120) + " (" + n.inDegree + " in, " + n.outDegree + " out)";
      g.appendChild(titleTag);

      // Non-colour signal for cycle members: outer dashed halo ring
      if (n.inCycle) {
        g.appendChild(svgEl("circle", {
          r: (r + 4.5).toFixed(1),
          class: "igv-node-cycle-ring",
        }));
      }

      const circle = svgEl("circle", {
        r: r.toFixed(1),
        fill: n.color || "#20d5bd",
        class: "igv-node-circle",
      });
      g.appendChild(circle);

      // Label (show short label; for very large graphs still show concise basename)
      const labelText = n.isFolderNode
        ? Core.sanitizeDisplayText(n.label + " (" + n.fileCount + ")", 32)
        : Core.sanitizeDisplayText(n.label, 28);
      const textEl = svgEl("text", {
        y: (r + 13).toFixed(1),
        "text-anchor": "middle",
        class: "igv-node-label",
      });
      textEl.textContent = labelText;
      g.appendChild(textEl);

      g.addEventListener("click", function (ev) {
        ev.stopPropagation();
        selectNode(n.id);
      });
      g.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          selectNode(n.id);
        }
      });

      nodesGroup.appendChild(g);
      state.nodeElements.set(n.id, g);
    }

    vp.appendChild(edgesGroup);
    vp.appendChild(nodesGroup);
    svg.appendChild(vp);

    // Click empty canvas clears selection
    svg.addEventListener("click", function () {
      if (state.selectedId) {
        state.selectedId = null;
        applySelectionAndSearchHighlights();
        renderInspector();
      }
    });

    attachPanAndZoom(svg, width, height);

    state.svgElement = svg;
    state.viewportGroup = vp;
    fitGraph();
    svgHost.replaceChildren(svg);
  }

  function attachPanAndZoom(svg, vbWidth, vbHeight) {
    const pointers = new Map();
    let isPanning = false;
    let panStartX = 0;
    let panStartY = 0;
    let originX = 0;
    let originY = 0;
    let pinchStartDist = 0;
    let pinchStartScale = 1;

    function clientToSvg(clientX, clientY) {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return { x: vbWidth / 2, y: vbHeight / 2 };
      return {
        x: ((clientX - rect.left) / rect.width) * vbWidth,
        y: ((clientY - rect.top) / rect.height) * vbHeight,
      };
    }

    svg.addEventListener("wheel", function handleWheel(ev) {
      ev.preventDefault();
      const pt = clientToSvg(ev.clientX, ev.clientY);
      const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
      zoomBy(factor, pt.x, pt.y);
    }, { passive: false });

    svg.addEventListener("pointerdown", function handlePointerDown(ev) {
      if (ev.target && ev.target.closest && ev.target.closest(".igv-node")) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      try { svg.setPointerCapture(ev.pointerId); } catch (_) {}

      if (pointers.size === 1) {
        isPanning = true;
        panStartX = ev.clientX;
        panStartY = ev.clientY;
        originX = state.transform.x;
        originY = state.transform.y;
      } else if (pointers.size === 2) {
        isPanning = false;
        const pts = Array.from(pointers.values());
        pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        pinchStartScale = state.transform.scale;
      }
    });

    svg.addEventListener("pointermove", function handlePointerMove(ev) {
      if (!pointers.has(ev.pointerId)) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (pointers.size === 1 && isPanning) {
        const dx = ((ev.clientX - panStartX) / rect.width) * vbWidth;
        const dy = ((ev.clientY - panStartY) / rect.height) * vbHeight;
        state.transform.x = originX + dx;
        state.transform.y = originY + dy;
        applyTransform();
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const targetScale = Math.max(0.25, Math.min(4, pinchStartScale * (dist / pinchStartDist)));
        const factor = targetScale / state.transform.scale;
        const svgPt = clientToSvg(midX, midY);
        zoomBy(factor, svgPt.x, svgPt.y);
      }
    });

    function endPointer(ev) {
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) pinchStartDist = 0;
      if (pointers.size === 0) isPanning = false;
    }

    svg.addEventListener("pointerup", endPointer);
    svg.addEventListener("pointercancel", endPointer);
  }

  function selectNode(nodeId) {
    state.selectedId = state.selectedId === nodeId ? null : nodeId;
    applySelectionAndSearchHighlights();
    renderInspector();
    if (state.selectedId) {
      announce("Selected " + Core.sanitizeDisplayText(state.selectedId, 80));
    }
  }

  function focusNodeFromIssue(fileId) {
    if (!state.analysis) return;
    let targetId = fileId;
    if (state.filters.groupByFolder) {
      const node = state.analysis.nodes.find((n) => n.id === fileId);
      if (node) targetId = node.folderGroup;
    }
    if (!state.currentNodes.some((n) => n.id === targetId)) {
      // Turn off restrictive filters if needed so the clicked file becomes visible
      state.filters.onlyCycles = false;
      state.filters.hideTests = false;
      if (filterOnlyCycles) filterOnlyCycles.checked = false;
      if (filterHideTests) filterHideTests.checked = false;
      rebuildVisibleGraph();
    }
    state.selectedId = targetId;
    applySelectionAndSearchHighlights();
    renderInspector();
    setView("graph");
    if (graphPanel && typeof graphPanel.scrollIntoView === "function") {
      graphPanel.scrollIntoView({ behavior: reducedMotionQuery.matches ? "auto" : "smooth", block: "nearest" });
    }
  }

  function applySelectionAndSearchHighlights() {
    const selected = state.selectedId;
    const query = state.searchQuery.trim().toLowerCase();

    const neighbourSet = new Set();
    if (selected) {
      neighbourSet.add(selected);
      for (let i = 0; i < state.currentEdges.length; i++) {
        const e = state.currentEdges[i];
        if (e.source === selected) neighbourSet.add(e.target);
        if (e.target === selected) neighbourSet.add(e.source);
      }
    }

    let matchCount = 0;
    state.nodeElements.forEach((g, id) => {
      const matchesSearch = !query || id.toLowerCase().includes(query);
      if (query && matchesSearch) matchCount++;

      let dimmed = false;
      if (selected && !neighbourSet.has(id)) dimmed = true;
      if (query && !matchesSearch) dimmed = true;

      g.classList.toggle("is-selected", id === selected);
      g.classList.toggle("is-neighbour", Boolean(selected && id !== selected && neighbourSet.has(id)));
      g.classList.toggle("is-match", Boolean(query && matchesSearch));
      g.classList.toggle("is-dimmed", dimmed);
      g.setAttribute("aria-pressed", String(id === selected));
    });

    for (let i = 0; i < state.edgeElements.length; i++) {
      const item = state.edgeElements[i];
      const e = item.edge;
      const connected = selected && (e.source === selected || e.target === selected);
      const dimmed = Boolean(selected && !connected);
      item.el.classList.toggle("is-highlighted", Boolean(connected));
      item.el.classList.toggle("is-dimmed", dimmed);
    }

    if (searchCount) {
      searchCount.textContent = query ? (matchCount + " match" + (matchCount === 1 ? "" : "es")) : "";
    }
    if (resetSelectBtn) {
      resetSelectBtn.disabled = !selected;
    }
  }

  // =========================================================================
  // Inspector side panel
  // =========================================================================
  function renderInspector() {
    if (!inspectorHost || !state.analysis) return;
    if (!state.selectedId) {
      inspectorHost.replaceChildren(
        el("h3", { text: "File inspector" }),
        el("p", {
          className: "igv-inspector-empty",
          text: "Click any node in the graph (or press Enter while focused) to see what it imports, what imports it, and any external packages it uses.",
        })
      );
      return;
    }

    const node = state.currentNodes.find((n) => n.id === state.selectedId);
    if (!node) {
      state.selectedId = null;
      renderInspector();
      return;
    }

    const outgoing = [];
    const incoming = [];
    for (let i = 0; i < state.currentEdges.length; i++) {
      const e = state.currentEdges[i];
      if (e.source === node.id) outgoing.push(e);
      if (e.target === node.id) incoming.push(e);
    }

    const badges = [];
    if (node.inCycle) badges.push(el("span", { className: "igv-badge igv-badge-cycle", text: "In circular dependency" }));
    if (node.isUnused) {
      badges.push(el("span", {
        className: node.isLikelyEntryPoint ? "igv-badge igv-badge-entry" : "igv-badge igv-badge-unused",
        text: node.isLikelyEntryPoint ? "Possible entry point" : "Unused candidate",
      }));
    }
    if (node.isFolderNode) {
      badges.push(el("span", { className: "igv-badge igv-badge-entry", text: node.fileCount + " files" }));
    }

    function edgeButtonList(list, field) {
      if (list.length === 0) {
        return el("p", { className: "igv-muted-note", text: "None in current view." });
      }
      return el("ul", { className: "igv-inspector-links" }, list.map((e) => {
        const target = e[field];
        const meta = e.isCycle ? "cycle" : (e.isTypeOnly ? "type-only" : (e.count > 1 ? e.count + "x" : ""));
        const btn = el("button", { type: "button", className: "igv-inspector-jump" }, [
          el("span", { text: Core.sanitizeDisplayText(target, 70) }),
          meta ? el("em", { text: meta }) : null,
        ]);
        btn.addEventListener("click", function () {
          state.selectedId = target;
          applySelectionAndSearchHighlights();
          renderInspector();
        });
        return el("li", null, [btn]);
      }));
    }

    const children = [
      el("div", { className: "igv-inspector-head" }, [
        el("h3", { text: node.isFolderNode ? "Folder details" : "File details" }),
        el("p", { className: "igv-inspector-path", text: Core.sanitizeDisplayText(node.id, Core.LIMITS.MAX_DISPLAY_NAME_LEN) }),
        badges.length ? el("div", { className: "igv-inspector-badges" }, badges) : null,
      ]),
      el("div", { className: "igv-inspector-group" }, [
        el("h4", { text: "Imports (" + outgoing.length + ")" }),
        edgeButtonList(outgoing, "target"),
      ]),
      el("div", { className: "igv-inspector-group" }, [
        el("h4", { text: "Imported by (" + incoming.length + ")" }),
        edgeButtonList(incoming, "source"),
      ]),
    ];

    if (!node.isFolderNode && node.externalPackages && node.externalPackages.length > 0) {
      children.push(el("div", { className: "igv-inspector-group" }, [
        el("h4", { text: "External packages (" + node.externalPackages.length + ")" }),
        el("ul", { className: "igv-pkg-list" }, node.externalPackages.map((pkg) =>
          el("li", { className: "igv-pkg-pill" }, [el("code", { text: Core.sanitizeDisplayText(pkg, 60) })])
        )),
      ]));
    }

    if (node.isFolderNode && node.files && node.files.length > 0) {
      children.push(el("div", { className: "igv-inspector-group" }, [
        el("h4", { text: "Files in this folder (" + node.files.length + ")" }),
        el("ul", { className: "igv-inspector-files" }, node.files.slice(0, 30).map((f) =>
          el("li", { text: Core.sanitizeDisplayText(f, 80) })
        )),
      ]));
    }

    inspectorHost.replaceChildren.apply(inspectorHost, children);
  }

  // =========================================================================
  // Accessible Sortable Table View
  // =========================================================================
  function statusRank(node) {
    if (node.inCycle) return 3;
    if (node.isUnused && !node.isLikelyEntryPoint) return 2;
    if (node.isUnused && node.isLikelyEntryPoint) return 1;
    return 0;
  }

  function statusLabel(node) {
    if (node.inCycle) return "In cycle";
    if (node.isUnused) return node.isLikelyEntryPoint ? "Possible entry point" : "Unused candidate";
    return "OK";
  }

  function renderTable() {
    if (!tableBody || !state.analysis) return;
    const query = state.searchQuery.trim().toLowerCase();
    const list = state.currentNodes.filter((n) => !query || n.id.toLowerCase().includes(query));
    const key = state.tableSort.key;
    const dir = state.tableSort.dir === "asc" ? 1 : -1;

    list.sort((a, b) => {
      let cmp = 0;
      if (key === "id") cmp = a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      else if (key === "folder") cmp = a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0;
      else if (key === "inDegree") cmp = a.inDegree - b.inDegree;
      else if (key === "outDegree") cmp = a.outDegree - b.outDegree;
      else if (key === "status") cmp = statusRank(a) - statusRank(b);
      if (cmp !== 0) return cmp * dir;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    sortButtons.forEach((btn) => {
      const col = btn.getAttribute("data-igv-sort");
      const th = btn.closest("th");
      if (th) {
        th.setAttribute("aria-sort", col === key ? (dir === 1 ? "ascending" : "descending") : "none");
      }
    });

    if (list.length === 0) {
      tableBody.replaceChildren(
        el("tr", null, [el("td", { colspan: "5", className: "igv-table-empty", text: "No files match the current search and filters." })])
      );
      return;
    }

    const cap = Math.min(list.length, 500);
    const rows = [];
    for (let i = 0; i < cap; i++) {
      const n = list[i];
      const fileBtn = el("button", { type: "button", className: "igv-table-file-btn", text: Core.sanitizeDisplayText(n.id, 96) });
      fileBtn.addEventListener("click", function () {
        state.selectedId = n.id;
        applySelectionAndSearchHighlights();
        renderInspector();
        setView("graph");
      });
      const badgeCls = n.inCycle
        ? "igv-badge igv-badge-cycle"
        : (n.isUnused ? (n.isLikelyEntryPoint ? "igv-badge igv-badge-entry" : "igv-badge igv-badge-unused") : "igv-badge igv-badge-ok");

      rows.push(el("tr", null, [
        el("th", { scope: "row" }, [fileBtn]),
        el("td", { text: Core.sanitizeDisplayText(n.folder, 36) }),
        el("td", { className: "igv-num", text: String(n.inDegree) }),
        el("td", { className: "igv-num", text: String(n.outDegree) }),
        el("td", null, [el("span", { className: badgeCls, text: statusLabel(n) })]),
      ]));
    }
    if (list.length > cap) {
      rows.push(el("tr", null, [
        el("td", { colspan: "5", className: "igv-table-empty", text: "Showing first " + cap + " of " + list.length + " items. Use Search to narrow the list." }),
      ]));
    }
    tableBody.replaceChildren.apply(tableBody, rows);
  }

  function setView(view) {
    state.activeView = view;
    if (viewGraphBtn) viewGraphBtn.setAttribute("aria-pressed", String(view === "graph"));
    if (viewTableBtn) viewTableBtn.setAttribute("aria-pressed", String(view === "table"));
    if (graphPanel) graphPanel.hidden = view !== "graph";
    if (tablePanel) tablePanel.hidden = view !== "table";
  }

  // =========================================================================
  // Client-side exports (Blob + URL.createObjectURL revoked right after)
  // =========================================================================
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function revokeLater() {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function setExportFeedback(msg) {
    if (exportFeedback) exportFeedback.textContent = msg;
    announce(msg);
  }

  function exportSvg(isTrusted) {
    if (!state.analysis || !state.currentLayout) return;
    const svgText = Core.buildSvgExport(state.currentNodes, state.currentEdges, state.currentLayout, {
      title: "Import Graph Visualizer",
    });
    downloadBlob(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }), "import-graph.svg");
    setExportFeedback("Downloaded import-graph.svg.");
    trackUsage(isTrusted, "export", "ok");
  }

  function exportPng(isTrusted) {
    if (!state.analysis || !state.currentLayout) return;
    const svgText = Core.buildSvgExport(state.currentNodes, state.currentEdges, state.currentLayout, {
      title: "Import Graph Visualizer",
    });
    const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const svgUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = function handleSvgLoaded() {
      try {
        const w = (state.currentLayout.width || 960) * 2;
        const h = (state.currentLayout.height || 620) * 2;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#071520";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(function handlePngBlob(pngBlob) {
          URL.revokeObjectURL(svgUrl);
          if (!pngBlob) {
            setExportFeedback("PNG export could not be created in this browser. Try Download SVG instead.");
            return;
          }
          downloadBlob(pngBlob, "import-graph.png");
          setExportFeedback("Downloaded import-graph.png.");
          trackUsage(isTrusted, "export", "ok");
        }, "image/png");
      } catch (_) {
        URL.revokeObjectURL(svgUrl);
        setExportFeedback("PNG export was blocked by the browser. Try Download SVG instead.");
      }
    };
    img.onerror = function handleSvgError() {
      URL.revokeObjectURL(svgUrl);
      setExportFeedback("Could not render PNG image. Try Download SVG instead.");
    };
    img.src = svgUrl;
  }

  function exportJson(isTrusted) {
    if (!state.analysis) return;
    const jsonText = Core.buildJsonExport(state.analysis);
    downloadBlob(new Blob([jsonText], { type: "application/json;charset=utf-8" }), "import-graph-report.json");
    setExportFeedback("Downloaded import-graph-report.json.");
    trackUsage(isTrusted, "export", "ok");
  }

  function exportMermaid(isTrusted) {
    if (!state.analysis) return;
    const mmd = Core.buildMermaidExport(state.analysis, {
      nodes: state.currentNodes,
      edges: state.currentEdges,
    });
    downloadBlob(new Blob([mmd], { type: "text/plain;charset=utf-8" }), "import-graph.mmd");
    setExportFeedback("Downloaded import-graph.mmd.");
    trackUsage(isTrusted, "export", "ok");
  }

  async function copySummary(isTrusted) {
    if (!state.analysis) return;
    const text = Core.buildTextSummary(state.analysis);
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      setExportFeedback("Clipboard access is unavailable in this browser. Use Download JSON to save the full report.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setExportFeedback("Copied plain-text summary to clipboard.");
      trackUsage(isTrusted, "export", "ok");
    } catch (_) {
      setExportFeedback("Could not copy to clipboard (permission denied). Use Download JSON instead.");
    }
  }

  // =========================================================================
  // Event wiring
  // =========================================================================
  async function startZipFile(file, isTrusted) {
    state.lastUserActionTrusted = Boolean(isTrusted);
    state.lastActionType = "analyze";
    state.cancelled = false;
    if (!file) return;
    if (file.size > Core.LIMITS.ZIP_MAX_TOTAL_BYTES) {
      showError("Zip archive too large", "This .zip file is larger than 60 MB. Extract it locally and choose a smaller subfolder.");
      return;
    }
    showLoading("Reading .zip file...", 20);
    try {
      const buffer = await file.arrayBuffer();
      if (state.cancelled) return;
      runAnalysisInWorker({ type: "analyze-zip", buffer }, [buffer], file.name || "archive.zip");
    } catch (_) {
      showError("Could not read .zip file", "Please check that the file is readable and try again.");
    }
  }

  if (folderBtn && folderInput) {
    folderBtn.addEventListener("click", function () {
      folderInput.value = "";
      folderInput.click();
    });
    folderInput.addEventListener("change", async function (ev) {
      state.lastUserActionTrusted = Boolean(ev.isTrusted);
      state.lastActionType = "analyze";
      state.cancelled = false;
      if (!folderInput.files || folderInput.files.length === 0) return;
      showLoading("Scanning selected folder...", 10);
      try {
        const files = await readFileListEntries(folderInput.files);
        if (!files || state.cancelled) return;
        const firstPath = folderInput.files[0].webkitRelativePath || "Project folder";
        const rootName = firstPath.split("/")[0] || "Project folder";
        runAnalysisInWorker({ type: "analyze-files", files }, null, rootName);
      } catch (err) {
        const code = err && err.code ? err.code : "ERROR";
        showError(errorTitleForCode(code), err && err.message ? err.message : "Could not read folder.");
      }
    });
  }

  if (zipBtn && zipInput) {
    zipBtn.addEventListener("click", function () {
      zipInput.value = "";
      zipInput.click();
    });
    zipInput.addEventListener("change", function (ev) {
      if (!zipInput.files || !zipInput.files[0]) return;
      startZipFile(zipInput.files[0], ev.isTrusted);
    });
  }

  if (sampleBtn) {
    sampleBtn.addEventListener("click", function (ev) {
      state.lastUserActionTrusted = Boolean(ev.isTrusted);
      state.lastActionType = "sample";
      state.cancelled = false;
      const files = Core.createSampleProject();
      runAnalysisInWorker({ type: "analyze-files", files }, null, "Sample TypeScript SaaS app");
    });
  }

  if (dropZone) {
    let dragDepth = 0;
    dropZone.addEventListener("dragenter", function (ev) {
      ev.preventDefault();
      dragDepth++;
      dropZone.classList.add("is-dragover");
    });
    dropZone.addEventListener("dragover", function (ev) {
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy";
    });
    dropZone.addEventListener("dragleave", function (ev) {
      ev.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropZone.classList.remove("is-dragover");
    });
    dropZone.addEventListener("drop", async function (ev) {
      ev.preventDefault();
      dragDepth = 0;
      dropZone.classList.remove("is-dragover");
      state.lastUserActionTrusted = Boolean(ev.isTrusted);
      state.lastActionType = "analyze";
      state.cancelled = false;
      showLoading("Inspecting dropped files...", 8);
      try {
        const dropped = await readDroppedItems(ev.dataTransfer);
        if (!dropped || state.cancelled) return;
        if (dropped.kind === "zip") {
          await startZipFile(dropped.file, ev.isTrusted);
        } else {
          const rootName = dropped.files[0] && dropped.files[0].path.includes("/")
            ? dropped.files[0].path.split("/")[0]
            : "Dropped project";
          runAnalysisInWorker({ type: "analyze-files", files: dropped.files }, null, rootName);
        }
      } catch (err) {
        const code = err && err.code ? err.code : "ERROR";
        showError(errorTitleForCode(code), err && err.message ? err.message : "Could not read dropped files.");
      }
    });
  }

  if (cancelBtn) {
    cancelBtn.addEventListener("click", function () {
      state.cancelled = true;
      stopWorker();
      showIdle();
      announce("Analysis cancelled.");
    });
  }

  if (errorRetryBtn) {
    errorRetryBtn.addEventListener("click", function () {
      if (errorBox) errorBox.hidden = true;
      if (folderBtn && !folderBtn.disabled) folderBtn.focus();
      else if (zipBtn) zipBtn.focus();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      clearAllData(true);
    });
  }

  // Issue tab keyboard + click navigation
  issueTabs.forEach((btn, idx) => {
    btn.addEventListener("click", function () {
      setIssueTab(btn.getAttribute("data-igv-issue-tab"));
    });
    btn.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      const next = issueTabs[(idx + (ev.key === "ArrowRight" ? 1 : issueTabs.length - 1)) % issueTabs.length];
      next.focus();
      setIssueTab(next.getAttribute("data-igv-issue-tab"));
    });
  });

  // Search & filter controls
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      state.searchQuery = searchInput.value;
      applySelectionAndSearchHighlights();
      renderTable();
    });
    searchInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        const q = state.searchQuery.trim().toLowerCase();
        if (!q) return;
        const first = state.currentNodes.find((n) => n.id.toLowerCase().includes(q));
        if (first) {
          state.selectedId = first.id;
          applySelectionAndSearchHighlights();
          renderInspector();
        }
      }
    });
  }

  function wireFilter(checkbox, key) {
    if (!checkbox) return;
    checkbox.addEventListener("change", function () {
      state.filters[key] = Boolean(checkbox.checked);
      rebuildVisibleGraph();
    });
  }
  wireFilter(filterHideTypes, "hideTypeOnly");
  wireFilter(filterHideTests, "hideTests");
  wireFilter(filterGroupFolder, "groupByFolder");
  wireFilter(filterOnlyCycles, "onlyCycles");

  if (viewGraphBtn) viewGraphBtn.addEventListener("click", function () { setView("graph"); });
  if (viewTableBtn) viewTableBtn.addEventListener("click", function () { setView("table"); });

  if (zoomInBtn) zoomInBtn.addEventListener("click", function () { zoomBy(1.25); });
  if (zoomOutBtn) zoomOutBtn.addEventListener("click", function () { zoomBy(1 / 1.25); });
  if (zoomFitBtn) zoomFitBtn.addEventListener("click", function () { fitGraph(); });
  if (resetSelectBtn) {
    resetSelectBtn.addEventListener("click", function () {
      state.selectedId = null;
      applySelectionAndSearchHighlights();
      renderInspector();
    });
  }

  // Sortable table headers
  sortButtons.forEach((btn) => {
    btn.addEventListener("click", function () {
      const col = btn.getAttribute("data-igv-sort");
      if (state.tableSort.key === col) {
        state.tableSort.dir = state.tableSort.dir === "asc" ? "desc" : "asc";
      } else {
        state.tableSort.key = col;
        state.tableSort.dir = (col === "inDegree" || col === "outDegree" || col === "status") ? "desc" : "asc";
      }
      renderTable();
    });
  });

  // Exports
  if (exportSvgBtn) exportSvgBtn.addEventListener("click", function (ev) { exportSvg(ev.isTrusted); });
  if (exportPngBtn) exportPngBtn.addEventListener("click", function (ev) { exportPng(ev.isTrusted); });
  if (exportJsonBtn) exportJsonBtn.addEventListener("click", function (ev) { exportJson(ev.isTrusted); });
  if (exportMermaidBtn) exportMermaidBtn.addEventListener("click", function (ev) { exportMermaid(ev.isTrusted); });
  if (copySummaryBtn) copySummaryBtn.addEventListener("click", function (ev) { copySummary(ev.isTrusted); });
})(typeof window !== "undefined" ? window : globalThis);
