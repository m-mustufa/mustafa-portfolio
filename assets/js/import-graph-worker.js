/* Same-origin Web Worker for Import Graph Visualizer.
 * Runs zip extraction, import scanning, graph analysis and layout off the main thread.
 * Never makes network requests and never logs file names or contents.
 */
(function importGraphWorker() {
  "use strict";

  const query = (typeof self !== "undefined" && self.location && self.location.search) ? self.location.search : "";
  importScripts("import-graph-core.js" + query);

  const Core = self.ImportGraphCore;

  function postProgress(phase, current, total, message) {
    self.postMessage({
      type: "progress",
      phase: phase || "analyzing",
      current: current || 0,
      total: total || 0,
      message: message || "",
    });
  }

  function safeErrorCode(err) {
    return err && typeof err.code === "string" ? err.code : "WORKER_ERROR";
  }

  function safeErrorMessage(err) {
    if (err && typeof err.code === "string" && typeof err.message === "string") {
      return err.message;
    }
    return "Analysis failed unexpectedly. Please try a smaller folder or a different archive.";
  }

  self.onmessage = async function handleMessage(event) {
    const msg = event && event.data ? event.data : {};
    const reducedMotion = Boolean(msg.reducedMotion);
    let lastProgressAt = 0;

    function throttledProgress(info) {
      const now = Date.now();
      if (now - lastProgressAt < 80 && info.current < info.total) return;
      lastProgressAt = now;
      const label = info.phase === "unzipping"
        ? "Reading archive (" + info.current + " of " + info.total + " entries)"
        : info.phase === "graph"
          ? "Finding circular dependencies and hubs"
          : "Analyzing " + info.current + " of " + info.total + " files";
      postProgress(info.phase, info.current, info.total, label);
    }

    try {
      let files = null;
      let zipStats = null;

      if (msg.type === "analyze-zip") {
        postProgress("unzipping", 0, 0, "Inspecting zip archive...");
        const zipResult = await Core.readZip(msg.buffer, {
          shouldInclude: function shouldIncludeZipPath(p) {
            if (Core.shouldIgnorePath(p)) return false;
            return Core.isSupportedSourcePath(p) || Core.isConfigFilePath(p);
          },
          onProgress: throttledProgress,
        });
        if (!zipResult.files.length) {
          throw Core.makeError(
            zipResult.entryCount === 0 ? "EMPTY_INPUT" : "NO_SUPPORTED_FILES",
            zipResult.entryCount === 0
              ? "This zip archive is empty."
              : "No supported JavaScript or TypeScript files were found inside this zip archive."
          );
        }
        files = zipResult.files;
        zipStats = { entryCount: zipResult.entryCount, skippedCount: zipResult.skippedCount };
      } else if (msg.type === "analyze-files") {
        files = Array.isArray(msg.files) ? msg.files : [];
      } else {
        throw Core.makeError("INVALID_REQUEST", "Unsupported analysis request.");
      }

      postProgress("scanning", 0, files.length, "Analyzing " + files.length + " files...");
      const analysis = Core.analyzeProject(files, {
        onProgress: throttledProgress,
      });

      postProgress("layout", analysis.nodes.length, analysis.nodes.length, "Computing graph layout...");
      const folderGraph = Core.buildFolderGraph(analysis, {});
      const folderLayout = Core.computeLayout(folderGraph.nodes, folderGraph.edges, {
        width: 1200,
        height: 760,
        reducedMotion,
      });

      let fileLayout = null;
      if (!analysis.autoFolderMode) {
        fileLayout = Core.computeLayout(analysis.nodes, analysis.edges, {
          width: 1200,
          height: 760,
          reducedMotion,
        });
      }

      self.postMessage({
        type: "result",
        analysis,
        fileLayout,
        folderGraph,
        folderLayout,
        zipStats,
      });
    } catch (err) {
      self.postMessage({
        type: "error",
        code: safeErrorCode(err),
        message: safeErrorMessage(err),
      });
    }
  };
})();
