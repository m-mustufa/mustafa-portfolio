(function importGraphVisualizerUI(root) {
  "use strict";

  if (typeof document === "undefined") return;
  const Core = root.ImportGraphCore;
  if (!Core) return;

  const app = document.querySelector("[data-igv-app]");
  if (!app) return;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const REPORT_PATH = "/tools/import-graph-report.html";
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

  function shortBasename(filePath, maxLen) {
    const clean = String(filePath || "");
    const slash = clean.lastIndexOf("/");
    const base = slash === -1 ? clean : clean.slice(slash + 1);
    return Core.sanitizeDisplayText(base || clean, maxLen || 28);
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
  const flowHint = app.querySelector("[data-igv-flow-hint]");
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
  const openReportBtn = app.querySelector("[data-igv-open-report]");

  const exportContainer = app.querySelector("[data-igv-export-container]");
  const exportToggleBtn = app.querySelector("[data-igv-export-toggle]");
  const exportMenu = app.querySelector("[data-igv-export-menu]");
  const exportMenuItems = exportMenu ? Array.from(exportMenu.querySelectorAll("[data-igv-export]")) : [];
  const exportFeedback = app.querySelector("[data-igv-export-feedback]");

  const searchInput = app.querySelector("[data-igv-search]");
  const searchCount = app.querySelector("[data-igv-search-count]");
  const filterHideTests = app.querySelector("[data-igv-filter='hideTests']");
  const filterGroupFolder = app.querySelector("[data-igv-filter='groupByFolder']");
  const filterOnlyCycles = app.querySelector("[data-igv-filter='onlyCycles']");

  const viewListBtn = app.querySelector("[data-igv-view-list]");
  const graphPanel = app.querySelector("[data-igv-graph-panel]");
  const tablePanel = app.querySelector("[data-igv-table-panel]");

  const zoomInBtn = app.querySelector("[data-igv-zoom='in']");
  const zoomOutBtn = app.querySelector("[data-igv-zoom='out']");
  const zoomFitBtn = app.querySelector("[data-igv-zoom='fit']");

  const svgHost = app.querySelector("[data-igv-svg-host]");
  const legendHost = app.querySelector("[data-igv-legend]");
  const inspectorHost = app.querySelector("[data-igv-inspector]");
  const tableBody = app.querySelector("[data-igv-table-body]");
  const sortButtons = Array.from(app.querySelectorAll("[data-igv-sort]"));
  const findingsGrid = app.querySelector("[data-igv-findings]");

  const workerUrl = app.getAttribute("data-worker-src") || "/assets/js/import-graph-worker.js";

  // Application state (memory-only, cleared on Clear or reload)
  const state = {
    worker: null,
    timerId: 0,
    cancelled: false,
    analysis: null,
    projectLabel: "",
    analyzedAt: "",
    fileLayout: null,
    folderGraph: null,
    folderLayout: null,
    currentNodes: [],
    currentEdges: [],
    currentLayout: null,
    topHubIds: new Set(),
    selectedId: null,
    hoveredId: null,
    activeView: "graph",
    searchQuery: "",
    filters: {
      hideTests: false,
      groupByFolder: false,
      onlyCycles: false,
    },
    tableSort: { key: "inDegree", dir: "desc" },
    viewBox: { width: 1200, height: 700 },
    transform: { x: 0, y: 0, scale: 1 },
    fitScale: 1,
    svgElement: null,
    viewportGroup: null,
    nodeElements: new Map(),
    nodeLabelElements: new Map(),
    edgeElements: [],
    reportWindows: new Set(),
    lastUserActionTrusted: false,
    lastActionType: "analyze",
  };

  // Detect browser support for folder picking
  const supportsFolderPicker = folderInput && ("webkitdirectory" in folderInput);
  if (!supportsFolderPicker && folderBtn) {
    folderBtn.disabled = true;
    if (browserNote) {
      browserNote.hidden = false;
      browserNote.textContent = "Your browser does not support folder selection (webkitdirectory). Drop a .zip archive or click Choose .zip instead.";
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
    app.classList.remove("has-results");
    if (loadingBox) loadingBox.hidden = true;
    if (errorBox) errorBox.hidden = true;
    if (resultsBox) resultsBox.hidden = true;
    if (dropZone) dropZone.hidden = false;
    if (flowHint) flowHint.hidden = false;
  }

  function showLoading(message, percent) {
    app.classList.remove("has-results");
    if (dropZone) dropZone.hidden = true;
    if (flowHint) flowHint.hidden = true;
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
    app.classList.remove("has-results");
    if (loadingBox) loadingBox.hidden = true;
    if (resultsBox) resultsBox.hidden = true;
    if (dropZone) dropZone.hidden = false;
    if (flowHint) flowHint.hidden = false;
    if (errorBox) errorBox.hidden = false;
    if (errorTitle) errorTitle.textContent = title || "Could not analyze project";
    if (errorMessage) errorMessage.textContent = message || "Please try a smaller folder or a valid .zip archive.";
    announce(message || "Could not analyze project.");
    trackUsage(state.lastUserActionTrusted, state.lastActionType, "error");
  }

  function closeExportMenu(restoreFocus) {
    if (!exportMenu || !exportToggleBtn) return;
    if (exportMenu.hidden) return;
    exportMenu.hidden = true;
    exportToggleBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) exportToggleBtn.focus();
  }

  function openExportMenu(focusFirst) {
    if (!exportMenu || !exportToggleBtn) return;
    exportMenu.hidden = false;
    exportToggleBtn.setAttribute("aria-expanded", "true");
    if (focusFirst && exportMenuItems.length > 0) {
      exportMenuItems[0].focus();
    }
  }

  function clearAllData(userInitiated) {
    stopWorker();
    closeExportMenu(false);
    state.cancelled = true;
    state.analysis = null;
    state.projectLabel = "";
    state.analyzedAt = "";
    state.fileLayout = null;
    state.folderGraph = null;
    state.folderLayout = null;
    state.currentNodes = [];
    state.currentEdges = [];
    state.currentLayout = null;
    state.topHubIds.clear();
    state.selectedId = null;
    state.hoveredId = null;
    state.searchQuery = "";
    state.filters = { hideTests: false, groupByFolder: false, onlyCycles: false };
    state.nodeElements.clear();
    state.nodeLabelElements.clear();
    state.edgeElements = [];
    state.svgElement = null;
    state.viewportGroup = null;
    state.reportWindows.clear();

    if (folderInput) folderInput.value = "";
    if (zipInput) zipInput.value = "";
    if (searchInput) searchInput.value = "";
    if (filterHideTests) filterHideTests.checked = false;
    if (filterGroupFolder) filterGroupFolder.checked = false;
    if (filterOnlyCycles) filterOnlyCycles.checked = false;
    if (svgHost) svgHost.replaceChildren();
    if (legendHost) legendHost.replaceChildren();
    if (inspectorHost) { inspectorHost.hidden = true; inspectorHost.replaceChildren(); }
    if (tableBody) tableBody.replaceChildren();
    if (findingsGrid) findingsGrid.replaceChildren();
    if (exportFeedback) { exportFeedback.textContent = ""; exportFeedback.hidden = true; }
    if (noticeBox) { noticeBox.hidden = true; noticeBox.replaceChildren(); }

    setView("graph");
    showIdle();
    if (userInitiated) {
      announce("Project cleared from browser memory.");
      if (folderBtn && !folderBtn.disabled) folderBtn.focus();
      else if (zipBtn) zipBtn.focus();
    }
  }

  // =========================================================================
  // Same-origin in-memory report hand-off (no storage, no URL data, no network)
  // =========================================================================
  function pruneClosedReportWindows() {
    state.reportWindows.forEach(function (win) {
      try {
        if (!win || win.closed) state.reportWindows.delete(win);
      } catch (_) {
        state.reportWindows.delete(win);
      }
    });
  }

  function openFullReport(sectionAnchor) {
    if (!state.analysis) return;
    pruneClosedReportWindows();
    const safeAnchor = sectionAnchor && /^[a-zA-Z0-9_-]+$/.test(sectionAnchor) ? "#" + sectionAnchor : "";
    const targetUrl = REPORT_PATH + safeAnchor;
    // Intentionally omit noopener because this is strictly same-origin and the report reads data via postMessage.
    const popup = window.open(targetUrl, "_blank");
    if (!popup) {
      setExportFeedback("Popup was blocked by your browser. Allow popups for this site to open the full report.");
      return;
    }
    state.reportWindows.add(popup);
    try { popup.focus(); } catch (_) {}
  }

  window.addEventListener("message", function handleReportHandshake(event) {
    const origin = window.location && window.location.origin;
    if (!origin || origin === "null") return;
    if (event.origin !== origin) return;
    pruneClosedReportWindows();
    if (!event.source || !state.reportWindows.has(event.source)) return;
    const msg = event.data;
    if (!msg || typeof msg !== "object" || msg.type !== "igv-report-request") return;

    if (!state.analysis) {
      try {
        event.source.postMessage({ type: "igv-report-empty" }, origin);
      } catch (_) {}
      return;
    }

    const payload = Core.buildReportData(state.analysis, {
      projectName: state.projectLabel || "Analyzed project",
      generatedAt: state.analyzedAt || new Date().toISOString(),
    });
    try {
      event.source.postMessage({ type: "igv-report-data", payload: payload }, origin);
    } catch (_) {}
  });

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
        width: 1200,
        height: 760,
        reducedMotion: Boolean(reducedMotionQuery.matches),
      });
      const fileLayout = analysis.autoFolderMode
        ? null
        : Core.computeLayout(analysis.nodes, analysis.edges, {
            width: 1200,
            height: 760,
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
    state.projectLabel = Core.sanitizeDisplayText(projectLabel || "Analyzed project", 80);
    state.analyzedAt = new Date().toISOString();
    state.fileLayout = result.fileLayout;
    state.folderGraph = result.folderGraph;
    state.folderLayout = result.folderLayout;
    state.selectedId = null;
    state.hoveredId = null;
    state.searchQuery = "";
    state.filters = {
      hideTests: false,
      groupByFolder: Boolean(result.analysis.autoFolderMode),
      onlyCycles: false,
    };

    if (searchInput) searchInput.value = "";
    if (filterHideTests) filterHideTests.checked = false;
    if (filterGroupFolder) filterGroupFolder.checked = state.filters.groupByFolder;
    if (filterOnlyCycles) filterOnlyCycles.checked = false;
    if (exportFeedback) { exportFeedback.textContent = ""; exportFeedback.hidden = true; }
    closeExportMenu(false);

    app.classList.add("has-results");
    if (loadingBox) loadingBox.hidden = true;
    if (errorBox) errorBox.hidden = true;
    if (dropZone) dropZone.hidden = true;
    if (flowHint) flowHint.hidden = true;
    if (resultsBox) resultsBox.hidden = false;

    setView("graph");
    renderStatusBar();
    renderNotices();
    rebuildVisibleGraph();
    renderMainFindings();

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
  // Rendering: Slim Status Bar, Notices, Main Findings Strip
  // =========================================================================
  function renderStatusBar() {
    const a = state.analysis;
    if (!a) return;
    const s = a.summary;

    if (projectMeta) {
      projectMeta.textContent =
        Core.sanitizeDisplayText(state.projectLabel, 48) +
        " · " + s.filesScanned.toLocaleString("en-US") + (s.filesScanned === 1 ? " file" : " files");
    }

    const chipCycles = app.querySelector("[data-igv-chip='cycles']");
    if (chipCycles) {
      if (s.circularDependencies > 0) {
        chipCycles.textContent = s.circularDependencies.toLocaleString("en-US") + " circular";
        chipCycles.classList.add("is-danger");
        chipCycles.classList.remove("is-ok");
      } else {
        chipCycles.textContent = "No circular imports";
        chipCycles.classList.remove("is-danger");
        chipCycles.classList.add("is-ok");
      }
    }

    const chipUnused = app.querySelector("[data-igv-chip='unused']");
    if (chipUnused) {
      chipUnused.textContent = s.unusedFiles.toLocaleString("en-US") + " unused";
    }

    const chipHubs = app.querySelector("[data-igv-chip='hubs']");
    if (chipHubs) {
      chipHubs.textContent = a.hubsByIn.length.toLocaleString("en-US") + (a.hubsByIn.length === 1 ? " hub" : " hubs");
    }

    const chipImports = app.querySelector("[data-igv-chip='imports']");
    if (chipImports) {
      chipImports.textContent = s.importsFound.toLocaleString("en-US") + (s.importsFound === 1 ? " import" : " imports");
    }
  }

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

  function formatCompactCycle(cycle) {
    if (!Array.isArray(cycle) || cycle.length === 0) return "";
    const steps = cycle.length > 6
      ? cycle.slice(0, 3).map((p) => shortBasename(p, 24)).concat(["..."], cycle.slice(-2).map((p) => shortBasename(p, 24)))
      : cycle.map((p) => shortBasename(p, 24));
    return steps.join(" -> ");
  }

  function makeReportLinkBtn(anchor) {
    const btn = el("button", { type: "button", className: "igv-link-btn", text: "See all in full report" });
    btn.addEventListener("click", function () {
      openFullReport(anchor);
    });
    return btn;
  }

  function makeFindingFileBtn(fileId, metaText) {
    const btn = el("button", {
      type: "button",
      className: "igv-finding-item-btn",
      title: Core.sanitizeDisplayText(fileId, Core.LIMITS.MAX_DISPLAY_NAME_LEN),
    }, [
      el("span", { text: shortBasename(fileId, 34) }),
      metaText ? el("span", { className: "igv-finding-item-meta", text: metaText }) : null,
    ]);
    btn.addEventListener("click", function () {
      focusNodeFromFinding(fileId);
    });
    return btn;
  }

  function renderMainFindings() {
    if (!findingsGrid || !state.analysis) return;
    const a = state.analysis;
    const hasCycles = a.cycles.length > 0;
    const hasNonEntryUnused = a.summary.unusedNonEntryFiles > 0;
    const hasUnresolved = a.unresolvedImports.length > 0;

    if (!hasCycles && !hasNonEntryUnused && !hasUnresolved) {
      findingsGrid.classList.add("is-single");
      findingsGrid.replaceChildren(
        el("article", { className: "igv-finding-card is-clean" }, [
          el("div", null, [
            el("div", { className: "igv-finding-head" }, [
              el("h3", { text: "No circular imports found" }),
              el("span", { className: "igv-badge igv-badge-ok", text: "Clean" }),
            ]),
            el("p", {
              className: "igv-finding-ok",
              text: "No circular dependencies, non-entry unused files or unresolved imports were detected in the scanned files.",
            }),
          ]),
          makeReportLinkBtn("report-hubs"),
        ])
      );
      return;
    }

    findingsGrid.classList.remove("is-single");
    const cards = [];

    // Card 1: Circular dependencies
    if (hasCycles) {
      const moreCount = (a.cycles.length - 1) + (a.cyclesOverflow || 0);
      cards.push(
        el("article", { className: "igv-finding-card is-danger" }, [
          el("div", null, [
            el("div", { className: "igv-finding-head" }, [
              el("h3", { text: "Circular dependencies" }),
              el("span", { className: "igv-finding-count", text: String(a.summary.circularDependencies) }),
            ]),
            el("p", { className: "igv-finding-cycle", text: formatCompactCycle(a.cycles[0]) }),
            moreCount > 0 ? el("p", { className: "igv-finding-more", text: "+" + moreCount.toLocaleString("en-US") + " more" }) : null,
          ]),
          makeReportLinkBtn("report-cycles"),
        ])
      );
    } else {
      cards.push(
        el("article", { className: "igv-finding-card is-clean" }, [
          el("div", null, [
            el("div", { className: "igv-finding-head" }, [
              el("h3", { text: "Circular dependencies" }),
              el("span", { className: "igv-badge igv-badge-ok", text: "0" }),
            ]),
            el("p", { className: "igv-finding-ok", text: "No circular imports found." }),
          ]),
          makeReportLinkBtn("report-cycles"),
        ])
      );
    }

    // Card 2: Unused files (count and top 3 names)
    const topUnused = a.unusedFiles.slice(0, 3);
    cards.push(
      el("article", { className: "igv-finding-card" }, [
        el("div", null, [
          el("div", { className: "igv-finding-head" }, [
            el("h3", { text: "Unused files" }),
            el("span", { className: "igv-finding-count", text: a.unusedFiles.length.toLocaleString("en-US") }),
          ]),
          topUnused.length === 0
            ? el("p", { className: "igv-finding-ok", text: "Every scanned file is imported." })
            : el("ul", { className: "igv-finding-list" }, topUnused.map((u) =>
                el("li", null, [makeFindingFileBtn(u.id, u.isLikelyEntryPoint ? "entry?" : "unused")])
              )),
        ]),
        makeReportLinkBtn("report-unused"),
      ])
    );

    // Card 3: Biggest hubs (top 1 to 3 names)
    const topHubs = a.hubsByIn.slice(0, 3);
    cards.push(
      el("article", { className: "igv-finding-card" }, [
        el("div", null, [
          el("div", { className: "igv-finding-head" }, [
            el("h3", { text: "Biggest hubs" }),
            el("span", { className: "igv-finding-count", text: topHubs.length > 0 ? topHubs[0].inDegree + " in max" : "0" }),
          ]),
          topHubs.length === 0
            ? el("p", { className: "igv-finding-ok", text: "No internal imports found." })
            : el("ul", { className: "igv-finding-list" }, topHubs.map((h) =>
                el("li", null, [makeFindingFileBtn(h.id, h.inDegree + " in")])
              )),
        ]),
        makeReportLinkBtn("report-hubs"),
      ])
    );

    findingsGrid.replaceChildren.apply(findingsGrid, cards);
  }

  // =========================================================================
  // Graph filtering, auto-fit, smart labels & SVG rendering
  // =========================================================================
  function getFilteredGraph() {
    const a = state.analysis;
    if (!a) return { nodes: [], edges: [], layout: { width: 1200, height: 760, positions: {} } };

    if (state.filters.groupByFolder) {
      const noSubFilters = !state.filters.hideTests && !state.filters.onlyCycles;
      if (noSubFilters && state.folderGraph && state.folderLayout) {
        return { nodes: state.folderGraph.nodes, edges: state.folderGraph.edges, layout: state.folderLayout };
      }
      const fg = Core.buildFolderGraph(a, state.filters);
      const fl = Core.computeLayout(fg.nodes, fg.edges, {
        width: 1200,
        height: 760,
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
          width: 1200,
          height: 760,
          reducedMotion: Boolean(reducedMotionQuery.matches),
        });

    return { nodes: renderNodes, edges: renderEdges, layout };
  }

  function computeTopHubIds(nodes) {
    const sorted = nodes
      .slice()
      .sort((a, b) => {
        const wa = a.isFolderNode ? (a.fileCount || 0) : (a.inDegree || 0);
        const wb = b.isFolderNode ? (b.fileCount || 0) : (b.inDegree || 0);
        return (wb - wa) || (b.outDegree - a.outDegree) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      });
    const set = new Set();
    const limit = Math.min(8, sorted.length);
    for (let i = 0; i < limit; i++) {
      const w = sorted[i].isFolderNode ? (sorted[i].fileCount || 0) : (sorted[i].inDegree || 0);
      if (w > 0) set.add(sorted[i].id);
    }
    return set;
  }

  function rebuildVisibleGraph() {
    const g = getFilteredGraph();
    state.currentNodes = g.nodes;
    state.currentEdges = g.edges;
    state.currentLayout = g.layout;
    state.topHubIds = computeTopHubIds(g.nodes);

    if (state.selectedId && !g.nodes.some((n) => n.id === state.selectedId)) {
      state.selectedId = null;
    }
    if (state.hoveredId && !g.nodes.some((n) => n.id === state.hoveredId)) {
      state.hoveredId = null;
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
    let shownFolders = 0;
    seenFolders.forEach((color, folder) => {
      if (shownFolders >= 6) return;
      shownFolders++;
      const dot = el("span", { className: "igv-legend-dot", "aria-hidden": "true" });
      dot.style.backgroundColor = color;
      items.push(el("span", { className: "igv-legend-item" }, [dot, el("span", { text: Core.sanitizeDisplayText(folder, 20) })]));
    });
    if (seenFolders.size > shownFolders) {
      items.push(el("span", { className: "igv-legend-item igv-legend-note", text: "+" + (seenFolders.size - shownFolders) + " folders" }));
    }
    items.push(el("span", { className: "igv-legend-item" }, [
      el("span", { className: "igv-legend-ring-cycle", "aria-hidden": "true" }),
      el("span", { text: "Cycle" }),
    ]));
    items.push(el("span", { className: "igv-legend-item" }, [
      el("span", { className: "igv-legend-ring-unused", "aria-hidden": "true" }),
      el("span", { text: "Unused" }),
    ]));
    items.push(el("span", { className: "igv-legend-item igv-legend-note", text: "Size = importers" }));
    legendHost.replaceChildren.apply(legendHost, items);
  }

  function measureHostSize() {
    if (!svgHost) return { width: 1200, height: 700 };
    const rect = svgHost.getBoundingClientRect();
    if (rect && rect.width >= 200 && rect.height >= 200) {
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    }
    return { width: 1200, height: 700 };
  }

  function applyTransform() {
    if (!state.viewportGroup) return;
    const t = state.transform;
    state.viewportGroup.setAttribute(
      "transform",
      "translate(" + t.x.toFixed(1) + " " + t.y.toFixed(1) + ") scale(" + t.scale.toFixed(3) + ")"
    );
  }

  function fitGraph() {
    if (!state.svgElement || !state.currentLayout || !state.currentNodes.length) return;
    const size = measureHostSize();
    state.viewBox = size;
    state.svgElement.setAttribute("viewBox", "0 0 " + size.width + " " + size.height);

    const positions = state.currentLayout.positions || {};
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < state.currentNodes.length; i++) {
      const p = positions[state.currentNodes[i].id];
      if (!p) continue;
      const r = p.r || 10;
      const mx = r + 34;
      const myTop = r + 14;
      const myBot = r + 24;
      if (p.x - mx < minX) minX = p.x - mx;
      if (p.x + mx > maxX) maxX = p.x + mx;
      if (p.y - myTop < minY) minY = p.y - myTop;
      if (p.y + myBot > maxY) maxY = p.y + myBot;
    }

    if (!Number.isFinite(minX)) {
      state.transform = { x: 0, y: 0, scale: 1 };
      state.fitScale = 1;
      applyTransform();
      updateLabelVisibility();
      return;
    }

    const pad = Math.min(size.width, size.height) < 460 ? 24 : 38;
    const contentW = Math.max(80, maxX - minX);
    const contentH = Math.max(80, maxY - minY);
    const scale = Math.max(
      0.2,
      Math.min(2.6, Math.min((size.width - pad * 2) / contentW, (size.height - pad * 2) / contentH))
    );
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    state.fitScale = scale;
    state.transform = {
      x: size.width / 2 - midX * scale,
      y: size.height / 2 - midY * scale,
      scale: scale,
    };
    applyTransform();
    updateLabelVisibility();
  }

  function zoomBy(factor, centerX, centerY) {
    const svg = state.svgElement;
    if (!svg) return;
    const oldScale = state.transform.scale;
    const nextScale = Math.max(0.2, Math.min(5, oldScale * factor));
    if (nextScale === oldScale) return;
    const w = state.viewBox.width || 1200;
    const h = state.viewBox.height || 700;
    const cx = typeof centerX === "number" ? centerX : w / 2;
    const cy = typeof centerY === "number" ? centerY : h / 2;
    const ratio = nextScale / oldScale;
    state.transform.x = cx - (cx - state.transform.x) * ratio;
    state.transform.y = cy - (cy - state.transform.y) * ratio;
    state.transform.scale = nextScale;
    applyTransform();
    updateLabelVisibility();
  }

  // Show labels only for top hubs, cycle members, selected/hovered node & neighbours,
  // or all nodes when <= 25 nodes or zoomed in past threshold, with simple overlap avoidance.
  function updateLabelVisibility() {
    if (!state.currentLayout || !state.nodeLabelElements.size) return;
    const positions = state.currentLayout.positions || {};
    const t = state.transform;
    const selected = state.selectedId;
    const hovered = state.hoveredId;
    const query = state.searchQuery.trim().toLowerCase();
    const showAll = state.currentNodes.length <= 25 || t.scale >= Math.max(1.45, state.fitScale * 1.45);

    const neighbourSet = new Set();
    if (selected) {
      neighbourSet.add(selected);
      for (let i = 0; i < state.currentEdges.length; i++) {
        const e = state.currentEdges[i];
        if (e.source === selected) neighbourSet.add(e.target);
        if (e.target === selected) neighbourSet.add(e.source);
      }
    }

    const prioritized = [];
    for (let i = 0; i < state.currentNodes.length; i++) {
      const n = state.currentNodes[i];
      const textEl = state.nodeLabelElements.get(n.id);
      if (!textEl) continue;

      let priority = 0;
      if (n.id === selected || n.id === hovered) priority = 6;
      else if (query && n.id.toLowerCase().includes(query)) priority = 5;
      else if (selected && neighbourSet.has(n.id)) priority = 4;
      else if (n.inCycle) priority = 3;
      else if (state.topHubIds.has(n.id)) priority = 2;
      else if (showAll) priority = 1;

      if (priority === 0) {
        textEl.setAttribute("display", "none");
      } else {
        prioritized.push({ node: n, textEl: textEl, priority: priority });
      }
    }

    prioritized.sort((a, b) =>
      (b.priority - a.priority) ||
      (b.node.inDegree - a.node.inDegree) ||
      (a.node.id < b.node.id ? -1 : a.node.id > b.node.id ? 1 : 0)
    );

    const placed = [];
    for (let i = 0; i < prioritized.length; i++) {
      const item = prioritized[i];
      const n = item.node;
      const p = positions[n.id];
      if (!p) {
        item.textEl.setAttribute("display", "none");
        continue;
      }
      const r = p.r || 10;
      const labelLen = (item.textEl.textContent || "").length;
      const sx = p.x * t.scale + t.x;
      const sy = (p.y + r + 13) * t.scale + t.y;
      const boxW = Math.min(185 * t.scale, Math.max(30 * t.scale, labelLen * 6.4 * t.scale + 10));
      const boxH = 14.5 * t.scale + 4;
      const box = {
        x1: sx - boxW / 2,
        y1: sy - boxH * 0.78,
        x2: sx + boxW / 2,
        y2: sy + boxH * 0.28,
      };

      const mustShow = item.priority === 6;
      let overlaps = false;
      if (!mustShow) {
        for (let j = 0; j < placed.length; j++) {
          const b = placed[j];
          if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) {
            overlaps = true;
            break;
          }
        }
      }

      if (overlaps) {
        item.textEl.setAttribute("display", "none");
      } else {
        item.textEl.removeAttribute("display");
        placed.push(box);
      }
    }
  }

  function renderSvgGraph() {
    if (!svgHost) return;
    state.nodeElements.clear();
    state.nodeLabelElements.clear();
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
    const positions = layout.positions || {};
    const hostSize = measureHostSize();
    state.viewBox = hostSize;

    const svg = svgEl("svg", {
      class: "igv-svg",
      viewBox: "0 0 " + hostSize.width + " " + hostSize.height,
      role: "group",
      "aria-label": "Interactive import dependency graph. Use Tab and Enter to inspect files, or toggle View as list.",
    });

    const defs = svgEl("defs");
    const markerNormal = svgEl("marker", {
      id: "igv-live-arrow",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "5",
      markerHeight: "5",
      orient: "auto-start-reverse",
    });
    markerNormal.appendChild(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "#6f9aac" }));

    const markerCycle = svgEl("marker", {
      id: "igv-live-arrow-cycle",
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "5.8",
      markerHeight: "5.8",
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

      // Non-colour signal for cycle members: outer red double ring
      if (n.inCycle) {
        g.appendChild(svgEl("circle", {
          r: (r + 5).toFixed(1),
          class: "igv-node-cycle-ring",
        }));
      }

      const circle = svgEl("circle", {
        r: r.toFixed(1),
        fill: n.color || "#20d5bd",
        class: "igv-node-circle",
      });
      g.appendChild(circle);

      const labelText = n.isFolderNode
        ? Core.sanitizeDisplayText(n.label + " (" + n.fileCount + ")", 28)
        : shortBasename(n.label || n.id, 24);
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
      g.addEventListener("pointerenter", function () {
        state.hoveredId = n.id;
        applySelectionAndSearchHighlights();
        updateLabelVisibility();
      });
      g.addEventListener("pointerleave", function () {
        if (state.hoveredId === n.id) {
          state.hoveredId = null;
          applySelectionAndSearchHighlights();
          updateLabelVisibility();
        }
      });

      nodesGroup.appendChild(g);
      state.nodeElements.set(n.id, g);
      state.nodeLabelElements.set(n.id, textEl);
    }

    vp.appendChild(edgesGroup);
    vp.appendChild(nodesGroup);
    svg.appendChild(vp);

    // Click empty canvas clears selection
    svg.addEventListener("click", function () {
      if (state.selectedId) {
        state.selectedId = null;
        applySelectionAndSearchHighlights();
        updateLabelVisibility();
        renderInspector();
      }
    });

    attachPanAndZoom(svg);

    state.svgElement = svg;
    state.viewportGroup = vp;
    svgHost.replaceChildren(svg);
    fitGraph();
  }

  function attachPanAndZoom(svg) {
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
      const vbW = state.viewBox.width || 1200;
      const vbH = state.viewBox.height || 700;
      if (!rect.width || !rect.height) return { x: vbW / 2, y: vbH / 2 };
      return {
        x: ((clientX - rect.left) / rect.width) * vbW,
        y: ((clientY - rect.top) / rect.height) * vbH,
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
        const dx = ((ev.clientX - panStartX) / rect.width) * (state.viewBox.width || 1200);
        const dy = ((ev.clientY - panStartY) / rect.height) * (state.viewBox.height || 700);
        state.transform.x = originX + dx;
        state.transform.y = originY + dy;
        applyTransform();
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const targetScale = Math.max(0.2, Math.min(5, pinchStartScale * (dist / pinchStartDist)));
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
    updateLabelVisibility();
    renderInspector();
    if (state.selectedId) {
      announce("Selected " + Core.sanitizeDisplayText(state.selectedId, 80));
    }
  }

  function focusNodeFromFinding(fileId) {
    if (!state.analysis) return;
    let targetId = fileId;
    if (state.filters.groupByFolder) {
      const node = state.analysis.nodes.find((n) => n.id === fileId);
      if (node) targetId = node.folderGroup;
    }
    if (!state.currentNodes.some((n) => n.id === targetId)) {
      state.filters.onlyCycles = false;
      state.filters.hideTests = false;
      if (filterOnlyCycles) filterOnlyCycles.checked = false;
      if (filterHideTests) filterHideTests.checked = false;
      rebuildVisibleGraph();
    }
    state.selectedId = targetId;
    setView("graph");
    applySelectionAndSearchHighlights();
    updateLabelVisibility();
    renderInspector();
    if (graphPanel && typeof graphPanel.scrollIntoView === "function") {
      graphPanel.scrollIntoView({ behavior: reducedMotionQuery.matches ? "auto" : "smooth", block: "nearest" });
    }
  }

  function applySelectionAndSearchHighlights() {
    const selected = state.selectedId;
    const hovered = state.hoveredId;
    const activeFocus = selected || hovered;
    const query = state.searchQuery.trim().toLowerCase();

    const neighbourSet = new Set();
    if (activeFocus) {
      neighbourSet.add(activeFocus);
      for (let i = 0; i < state.currentEdges.length; i++) {
        const e = state.currentEdges[i];
        if (e.source === activeFocus) neighbourSet.add(e.target);
        if (e.target === activeFocus) neighbourSet.add(e.source);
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
      g.classList.toggle("is-hovered", id === hovered && id !== selected);
      g.classList.toggle("is-match", Boolean(query && matchesSearch));
      g.classList.toggle("is-dimmed", dimmed);
      g.setAttribute("aria-pressed", String(id === selected));
    });

    for (let i = 0; i < state.edgeElements.length; i++) {
      const item = state.edgeElements[i];
      const e = item.edge;
      const connectedSelected = selected && (e.source === selected || e.target === selected);
      const connectedHovered = hovered && (e.source === hovered || e.target === hovered);
      const highlighted = Boolean(connectedSelected || connectedHovered);
      const dimmed = Boolean((selected && !connectedSelected && !connectedHovered) || (!selected && hovered && !connectedHovered));
      item.el.classList.toggle("is-highlighted", highlighted);
      item.el.classList.toggle("is-dimmed", dimmed);
    }

    if (searchCount) {
      searchCount.textContent = query ? (matchCount + " match" + (matchCount === 1 ? "" : "es")) : "";
    }
  }

  // =========================================================================
  // Floating Inspector inside Graph (hidden until a node is selected)
  // =========================================================================
  function renderInspector() {
    if (!inspectorHost || !state.analysis) return;
    if (!state.selectedId) {
      inspectorHost.hidden = true;
      inspectorHost.replaceChildren();
      return;
    }

    const node = state.currentNodes.find((n) => n.id === state.selectedId);
    if (!node) {
      state.selectedId = null;
      inspectorHost.hidden = true;
      inspectorHost.replaceChildren();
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
    if (node.inCycle) badges.push(el("span", { className: "igv-badge igv-badge-cycle", text: "In cycle" }));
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
          el("span", { text: Core.sanitizeDisplayText(target, 64) }),
          meta ? el("em", { text: meta }) : null,
        ]);
        btn.addEventListener("click", function () {
          state.selectedId = target;
          applySelectionAndSearchHighlights();
          updateLabelVisibility();
          renderInspector();
        });
        return el("li", null, [btn]);
      }));
    }

    const closeBtn = el("button", {
      type: "button",
      className: "igv-inspector-close",
      "aria-label": "Close file inspector",
      text: "×",
    });
    closeBtn.addEventListener("click", function () {
      state.selectedId = null;
      applySelectionAndSearchHighlights();
      updateLabelVisibility();
      renderInspector();
    });

    const children = [
      el("div", { className: "igv-inspector-top" }, [
        el("h3", { text: node.isFolderNode ? Core.sanitizeDisplayText(node.label, 40) : shortBasename(node.id, 40) }),
        closeBtn,
      ]),
      el("p", { className: "igv-inspector-path", text: Core.sanitizeDisplayText(node.id, Core.LIMITS.MAX_DISPLAY_NAME_LEN) }),
      badges.length ? el("div", { className: "igv-inspector-badges" }, badges) : null,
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
          el("li", { className: "igv-pkg-pill", text: Core.sanitizeDisplayText(pkg, 48) })
        )),
      ]));
    }

    if (node.isFolderNode && node.files && node.files.length > 0) {
      children.push(el("div", { className: "igv-inspector-group" }, [
        el("h4", { text: "Files in folder (" + node.files.length + ")" }),
        el("ul", { className: "igv-inspector-files" }, node.files.slice(0, 20).map((f) =>
          el("li", { text: Core.sanitizeDisplayText(f, 70) })
        )),
      ]));
    }

    inspectorHost.hidden = false;
    inspectorHost.replaceChildren.apply(inspectorHost, children);
  }

  // =========================================================================
  // Accessible Sortable List/Table Alternative (behind View as list toggle)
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
        setView("graph");
        applySelectionAndSearchHighlights();
        updateLabelVisibility();
        renderInspector();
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
    const isList = view === "table";
    if (viewListBtn) {
      viewListBtn.setAttribute("aria-pressed", String(isList));
      viewListBtn.textContent = isList ? "View graph" : "View as list";
    }
    if (graphPanel) graphPanel.hidden = isList;
    if (tablePanel) tablePanel.hidden = !isList;
    if (!isList && state.svgElement) {
      fitGraph();
    }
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
    if (exportFeedback) {
      exportFeedback.textContent = msg;
      exportFeedback.hidden = !msg;
    }
    if (msg) announce(msg);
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
        const w = (state.currentLayout.width || 1200) * 2;
        const h = (state.currentLayout.height || 760) * 2;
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
      setExportFeedback("Clipboard access is unavailable in this browser. Use Download JSON instead.");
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

  if (openReportBtn) {
    openReportBtn.addEventListener("click", function () {
      openFullReport("");
    });
  }

  // Export dropdown menu (keyboard + outside click + Escape)
  if (exportToggleBtn && exportMenu) {
    exportToggleBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (exportMenu.hidden) openExportMenu(false);
      else closeExportMenu(false);
    });

    exportToggleBtn.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown" || ev.key === "Enter" || ev.key === " ") {
        if (exportMenu.hidden && (ev.key === "ArrowDown")) {
          ev.preventDefault();
          openExportMenu(true);
        }
      }
    });

    exportMenuItems.forEach((btn, idx) => {
      btn.addEventListener("click", function (ev) {
        const action = btn.getAttribute("data-igv-export");
        closeExportMenu(true);
        if (action === "svg") exportSvg(ev.isTrusted);
        else if (action === "png") exportPng(ev.isTrusted);
        else if (action === "json") exportJson(ev.isTrusted);
        else if (action === "mermaid") exportMermaid(ev.isTrusted);
        else if (action === "copy") copySummary(ev.isTrusted);
      });

      btn.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowDown") {
          ev.preventDefault();
          exportMenuItems[(idx + 1) % exportMenuItems.length].focus();
        } else if (ev.key === "ArrowUp") {
          ev.preventDefault();
          exportMenuItems[(idx - 1 + exportMenuItems.length) % exportMenuItems.length].focus();
        } else if (ev.key === "Home") {
          ev.preventDefault();
          exportMenuItems[0].focus();
        } else if (ev.key === "End") {
          ev.preventDefault();
          exportMenuItems[exportMenuItems.length - 1].focus();
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          closeExportMenu(true);
        } else if (ev.key === "Tab") {
          closeExportMenu(false);
        }
      });
    });

    document.addEventListener("click", function (ev) {
      if (!exportMenu.hidden && exportContainer && !exportContainer.contains(ev.target)) {
        closeExportMenu(false);
      }
    });
  }

  // Global Escape handler: closes Export menu first, otherwise closes floating inspector
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    if (exportMenu && !exportMenu.hidden) {
      ev.preventDefault();
      closeExportMenu(true);
      return;
    }
    if (state.selectedId) {
      state.selectedId = null;
      applySelectionAndSearchHighlights();
      updateLabelVisibility();
      renderInspector();
      announce("Selection cleared.");
    }
  });

  // Search & filter controls
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      state.searchQuery = searchInput.value;
      applySelectionAndSearchHighlights();
      updateLabelVisibility();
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
          updateLabelVisibility();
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
  wireFilter(filterHideTests, "hideTests");
  wireFilter(filterGroupFolder, "groupByFolder");
  wireFilter(filterOnlyCycles, "onlyCycles");

  if (viewListBtn) {
    viewListBtn.addEventListener("click", function () {
      setView(state.activeView === "table" ? "graph" : "table");
    });
  }

  if (zoomInBtn) zoomInBtn.addEventListener("click", function () { zoomBy(1.25); });
  if (zoomOutBtn) zoomOutBtn.addEventListener("click", function () { zoomBy(1 / 1.25); });
  if (zoomFitBtn) zoomFitBtn.addEventListener("click", function () { fitGraph(); });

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
})(typeof window !== "undefined" ? window : globalThis);
