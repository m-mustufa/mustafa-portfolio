(function importGraphCoreModule(root) {
  "use strict";

  const LIMITS = Object.freeze({
    MAX_FILES: 5000,
    MAX_FILE_BYTES: 1572864, // 1.5 MB per source file
    MAX_TOTAL_BYTES: 62914560, // 60 MB total read
    TIME_BUDGET_MS: 20000, // 20 s parse/analysis budget
    MAX_EDGES_SHOWN: 12000,
    MAX_NODES_RENDER: 350, // Above this, switch to folder-level summary
    MAX_CYCLES_REPORTED: 50,
    MAX_SINGLE_LINE_CHARS: 10000,
    MAX_DISPLAY_NAME_LEN: 120,
    MAX_TSCONFIG_EXTENDS_DEPTH: 1,
    ZIP_MAX_ENTRIES: 5000,
    ZIP_MAX_ENTRY_BYTES: 1572864, // 1.5 MB per zip entry
    ZIP_MAX_TOTAL_BYTES: 62914560, // 60 MB total uncompressed
    ZIP_MAX_RATIO: 100, // Compression-ratio cap (zip bomb)
    ZIP_RATIO_MIN_UNCOMPRESSED: 65536, // Apply ratio cap above 64 KiB
  });

  const SUPPORTED_EXTENSIONS = Object.freeze([
    ".js", ".jsx", ".mjs", ".cjs",
    ".ts", ".tsx", ".mts", ".cts",
    ".vue", ".svelte", ".astro",
  ]);

  const SUPPORTED_EXT_SET = new Set(SUPPORTED_EXTENSIONS);

  const PROBE_EXTENSIONS = Object.freeze([
    ".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs",
    ".vue", ".svelte", ".astro",
  ]);

  const TS_ESM_EXT_MAP = Object.freeze({
    ".js": [".ts", ".tsx", ".mts", ".cts", ".jsx", ".js"],
    ".jsx": [".tsx", ".ts", ".jsx", ".js"],
    ".mjs": [".mts", ".ts", ".mjs"],
    ".cjs": [".cts", ".ts", ".cjs"],
  });

  const IGNORED_DIRS = new Set([
    "node_modules", ".git", "dist", "build", ".next", "coverage",
    "vendor", ".nuxt", ".svelte-kit", ".astro", ".output", ".cache",
    ".turbo", ".parcel-cache", ".vite", "out", "__pycache__",
  ]);

  const ASSET_EXTENSIONS = new Set([
    ".css", ".scss", ".sass", ".less", ".styl", ".pcss",
    ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".ico", ".bmp",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".json", ".jsonc", ".yaml", ".yml", ".toml", ".xml", ".csv",
    ".md", ".mdx", ".txt", ".html", ".htm", ".wasm",
    ".mp4", ".webm", ".mp3", ".wav", ".ogg", ".pdf",
  ]);

  const ENTRY_BASENAMES = new Set([
    "index", "main", "app", "server", "client", "entry",
    "entry-client", "entry-server", "cli", "bin", "worker",
    "sw", "service-worker", "bootstrap", "setup", "layout",
    "page", "error", "loading", "not-found", "route", "middleware",
    "_app", "_document", "_error", "instrumentation", "global", "globals",
  ]);

  const ENTRY_DIRS = new Set([
    "pages", "routes", "api", "functions", "scripts", "bin", "cmd",
    "tests", "__tests__", "test", "spec", "specs", "stories", "__stories__",
    "e2e", "cypress", "playwright",
  ]);

  const TEST_OR_STORY_DIRS = new Set([
    "tests", "__tests__", "test", "spec", "specs", "stories", "__stories__",
    "e2e", "cypress", "playwright", "__mocks__",
  ]);

  const FOLDER_PALETTE = Object.freeze([
    "#20d5bd", // teal
    "#56b4e9", // sky blue (Okabe-Ito)
    "#e69f00", // orange (Okabe-Ito)
    "#cc79a7", // reddish purple (Okabe-Ito)
    "#f0e442", // yellow (Okabe-Ito)
    "#009e73", // bluish green (Okabe-Ito)
    "#d55e00", // vermilion (Okabe-Ito)
    "#9ca3f7", // soft periwinkle
  ]);

  function makeError(code, message, details) {
    const err = new Error(message);
    err.code = code;
    if (details) err.details = details;
    return err;
  }

  function compareStr(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // Strip bidi/RTL override controls and ASCII control characters; cap length.
  function sanitizeDisplayText(value, maxLen) {
    const limit = typeof maxLen === "number" && maxLen > 0 ? maxLen : LIMITS.MAX_DISPLAY_NAME_LEN;
    let text = String(value == null ? "" : value);
    // Replace CR/LF/Tab with a single space, strip bidi controls and remaining control chars.
    text = text
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");
    if (text.length > limit) {
      if (limit <= 3) return text.slice(0, limit);
      return text.slice(0, limit - 3) + "...";
    }
    return text;
  }

  function escapeXml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeMermaidId(id, index) {
    const idx = typeof index === "number" ? index : 0;
    const base = String(id || "")
      .replace(/[^a-zA-Z0-9]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 24);
    return base ? "n" + idx + "_" + base : "n" + idx;
  }

  function escapeMermaidLabel(value, maxLen) {
    const clean = sanitizeDisplayText(value, maxLen);
    return clean
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/`/g, "&#96;")
      .replace(/\[/g, "&#91;")
      .replace(/\]/g, "&#93;");
  }

  function getExtension(filePath) {
    const clean = String(filePath || "");
    const slash = clean.lastIndexOf("/");
    const base = slash === -1 ? clean : clean.slice(slash + 1);
    const dot = base.lastIndexOf(".");
    if (dot <= 0) return "";
    return base.slice(dot).toLowerCase();
  }

  function getBasename(filePath) {
    const clean = String(filePath || "");
    const slash = clean.lastIndexOf("/");
    return slash === -1 ? clean : clean.slice(slash + 1);
  }

  function getDirname(filePath) {
    const clean = String(filePath || "");
    const slash = clean.lastIndexOf("/");
    return slash === -1 ? "" : clean.slice(0, slash);
  }

  function isSupportedSourcePath(filePath) {
    const ext = getExtension(filePath);
    if (!SUPPORTED_EXT_SET.has(ext)) return false;
    const lower = String(filePath || "").toLowerCase();
    if (lower.endsWith(".d.ts") || lower.endsWith(".d.mts") || lower.endsWith(".d.cts")) return false;
    if (lower.endsWith(".min.js") || lower.endsWith(".min.mjs") || lower.endsWith(".min.cjs")) return false;
    if (lower.endsWith(".bundle.js") || lower.endsWith(".chunk.js")) return false;
    return true;
  }

  function isConfigFilePath(filePath) {
    const base = getBasename(filePath).toLowerCase();
    return base === "tsconfig.json" || base === "jsconfig.json" || /^tsconfig\.[^/]+\.json$/.test(base);
  }

  function shouldIgnorePath(filePath) {
    const norm = String(filePath || "").replace(/\\/g, "/");
    const parts = norm.split("/").filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (IGNORED_DIRS.has(seg) || (seg.startsWith(".") && seg !== ".")) {
        return true;
      }
    }
    const base = parts[parts.length - 1] || "";
    if (IGNORED_DIRS.has(base)) return true;
    const lower = base.toLowerCase();
    if (lower.endsWith(".min.js") || lower.endsWith(".min.mjs") || lower.endsWith(".min.cjs")) return true;
    if (lower.endsWith(".bundle.js") || lower.endsWith(".chunk.js")) return true;
    return false;
  }

  function isBinaryOrMinifiedContent(text) {
    if (typeof text !== "string") return { skip: true, reason: "binary" };
    const sampleLen = Math.min(text.length, 8192);
    let suspicious = 0;
    for (let i = 0; i < sampleLen; i++) {
      const ch = text.charCodeAt(i);
      if (ch === 0) return { skip: true, reason: "binary" };
      if ((ch < 32 && ch !== 9 && ch !== 10 && ch !== 13) || ch === 65533) {
        suspicious++;
      }
    }
    if (sampleLen > 0 && suspicious / sampleLen > 0.1) {
      return { skip: true, reason: "binary" };
    }
    // Check for huge single lines (bundled/minified files)
    let lineLen = 0;
    let maxLine = 0;
    let lineCount = 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i);
      if (ch === 10 || ch === 13) {
        if (lineLen > maxLine) maxLine = lineLen;
        lineLen = 0;
        lineCount++;
      } else {
        lineLen++;
      }
    }
    if (lineLen > maxLine) maxLine = lineLen;
    if (maxLine > LIMITS.MAX_SINGLE_LINE_CHARS) {
      return { skip: true, reason: "minified" };
    }
    if (text.length > 20000 && text.length / lineCount > 500) {
      return { skip: true, reason: "minified" };
    }
    return { skip: false, reason: null };
  }

  function normalizeRelativePath(rawPath) {
    let p = String(rawPath || "").replace(/\\/g, "/");
    p = p.replace(/^\/+/, "");
    while (p.startsWith("./")) p = p.slice(2);
    p = p.replace(/\/+/g, "/");
    if (p.endsWith("/")) p = p.slice(0, -1);
    return p;
  }

  // Strip a single shared root folder wrapper (common when dropping a folder or zipping a repo).
  function stripCommonRoot(entries) {
    if (!entries || entries.length === 0) return entries;
    let common = null;
    for (let i = 0; i < entries.length; i++) {
      const p = entries[i].path;
      const slash = p.indexOf("/");
      if (slash === -1) return entries;
      const first = p.slice(0, slash);
      if (common === null) common = first;
      else if (common !== first) return entries;
    }
    if (!common) return entries;
    const prefixLen = common.length + 1;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].path.length <= prefixLen) return entries;
    }
    return entries.map((e) => Object.assign({}, e, { path: e.path.slice(prefixLen) }));
  }

  // =========================================================================
  // JSONC parser (comments + trailing commas, linear time, safe)
  // =========================================================================
  function parseJsonc(source) {
    if (typeof source !== "string") return null;
    let src = source;
    if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
    const out = [];
    const len = src.length;
    let i = 0;
    while (i < len) {
      const ch = src.charCodeAt(i);
      // String literal
      if (ch === 34) { // "
        const start = i;
        i++;
        while (i < len) {
          const c = src.charCodeAt(i);
          if (c === 92) { // \
            i += 2;
            continue;
          }
          if (c === 34) {
            i++;
            break;
          }
          i++;
        }
        out.push(src.slice(start, i));
        continue;
      }
      // Line comment //
      if (ch === 47 && i + 1 < len && src.charCodeAt(i + 1) === 47) {
        i += 2;
        while (i < len && src.charCodeAt(i) !== 10 && src.charCodeAt(i) !== 13) i++;
        continue;
      }
      // Block comment /* ... */
      if (ch === 47 && i + 1 < len && src.charCodeAt(i + 1) === 42) {
        i += 2;
        while (i + 1 < len && !(src.charCodeAt(i) === 42 && src.charCodeAt(i + 1) === 47)) i++;
        i = i + 1 < len ? i + 2 : len;
        continue;
      }
      out.push(src[i]);
      i++;
    }
    const noComments = out.join("");
    // Strip trailing commas outside strings
    const cleaned = [];
    const nLen = noComments.length;
    i = 0;
    while (i < nLen) {
      const ch = noComments.charCodeAt(i);
      if (ch === 34) {
        const start = i;
        i++;
        while (i < nLen) {
          const c = noComments.charCodeAt(i);
          if (c === 92) { i += 2; continue; }
          if (c === 34) { i++; break; }
          i++;
        }
        cleaned.push(noComments.slice(start, i));
        continue;
      }
      if (ch === 44) { // ,
        let j = i + 1;
        while (j < nLen) {
          const ws = noComments.charCodeAt(j);
          if (ws === 32 || ws === 9 || ws === 10 || ws === 13) j++;
          else break;
        }
        if (j < nLen && (noComments.charCodeAt(j) === 125 || noComments.charCodeAt(j) === 93)) {
          i++;
          continue;
        }
      }
      cleaned.push(noComments[i]);
      i++;
    }
    try {
      return JSON.parse(cleaned.join(""));
    } catch (_) {
      return null;
    }
  }

  function joinPosix(baseDir, relPath) {
    const combined = baseDir ? baseDir + "/" + relPath : relPath;
    const rawParts = combined.split("/");
    const stack = [];
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      if (!part || part === ".") continue;
      if (part === "..") {
        if (stack.length === 0) return null; // Escaped project root
        stack.pop();
      } else {
        stack.push(part);
      }
    }
    return stack.join("/");
  }

  function loadTsConfigAliases(configFilesMap) {
    // Prefer root tsconfig.json, then jsconfig.json, then shortest path tsconfig.json
    const candidates = [];
    configFilesMap.forEach((_, p) => {
      const base = getBasename(p).toLowerCase();
      if (base === "tsconfig.json" || base === "jsconfig.json") {
        candidates.push(p);
      }
    });
    candidates.sort((a, b) => {
      const da = a.split("/").length;
      const db = b.split("/").length;
      if (da !== db) return da - db;
      const ba = getBasename(a).toLowerCase();
      const bb = getBasename(b).toLowerCase();
      if (ba !== bb) return ba === "tsconfig.json" ? -1 : 1;
      return compareStr(a, b);
    });
    if (candidates.length === 0) {
      return { baseUrl: null, paths: [], warnings: [] };
    }

    const warnings = [];
    function readOne(filePath, depth) {
      const text = configFilesMap.get(filePath);
      if (typeof text !== "string") return null;
      const parsed = parseJsonc(text);
      if (!parsed || typeof parsed !== "object") {
        warnings.push("Could not parse " + sanitizeDisplayText(filePath, 80) + " as JSON/JSONC.");
        return null;
      }
      let baseOptions = { baseUrl: null, paths: {}, configDir: getDirname(filePath) };
      if (typeof parsed.extends === "string" && parsed.extends.startsWith(".")) {
        if (depth < LIMITS.MAX_TSCONFIG_EXTENDS_DEPTH) {
          let extTarget = joinPosix(getDirname(filePath), parsed.extends);
          if (extTarget && !extTarget.endsWith(".json") && configFilesMap.has(extTarget + ".json")) {
            extTarget = extTarget + ".json";
          }
          if (extTarget && configFilesMap.has(extTarget)) {
            const parent = readOne(extTarget, depth + 1);
            if (parent) {
              baseOptions = {
                baseUrl: parent.baseUrl,
                paths: Object.assign({}, parent.paths),
                configDir: parent.configDir,
              };
            }
          }
        }
      }
      const co = parsed.compilerOptions && typeof parsed.compilerOptions === "object" ? parsed.compilerOptions : {};
      const dir = getDirname(filePath);
      let baseUrl = baseOptions.baseUrl;
      if (typeof co.baseUrl === "string") {
        const joined = joinPosix(dir, co.baseUrl);
        if (joined !== null) baseUrl = joined;
      }
      const mergedPaths = Object.assign({}, baseOptions.paths);
      if (co.paths && typeof co.paths === "object") {
        const keys = Object.keys(co.paths);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const val = co.paths[k];
          if (Array.isArray(val)) {
            mergedPaths[k] = val.filter((v) => typeof v === "string");
          }
        }
      }
      return { baseUrl, paths: mergedPaths, configDir: dir };
    }

    const loaded = readOne(candidates[0], 0);
    if (!loaded) return { baseUrl: null, paths: [], warnings };

    const effectiveBase = loaded.baseUrl !== null ? loaded.baseUrl : loaded.configDir;
    const compiledPaths = [];
    const keys = Object.keys(loaded.paths);
    for (let i = 0; i < keys.length; i++) {
      const pattern = keys[i];
      const targets = loaded.paths[pattern];
      if (!targets || !targets.length) continue;
      const star = pattern.indexOf("*");
      compiledPaths.push({
        pattern,
        hasStar: star !== -1,
        prefix: star === -1 ? pattern : pattern.slice(0, star),
        suffix: star === -1 ? "" : pattern.slice(star + 1),
        targets,
      });
    }
    // Longest prefix first, exact matches first
    compiledPaths.sort((a, b) => {
      if (a.hasStar !== b.hasStar) return a.hasStar ? 1 : -1;
      if (b.prefix.length !== a.prefix.length) return b.prefix.length - a.prefix.length;
      return compareStr(a.pattern, b.pattern);
    });

    return {
      baseUrl: loaded.baseUrl,
      effectiveBase,
      paths: compiledPaths,
      warnings,
    };
  }

  // =========================================================================
  // Script block extraction for .vue / .svelte / .astro (strictly linear)
  // =========================================================================
  function extractScriptBlocks(source, ext) {
    if (ext !== ".vue" && ext !== ".svelte" && ext !== ".astro") {
      return [source];
    }
    let src = source;
    if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
    const blocks = [];
    let searchFrom = 0;

    if (ext === ".astro") {
      // Frontmatter between leading --- and closing ---
      let i = 0;
      while (i < src.length && (src[i] === " " || src[i] === "\t" || src[i] === "\r" || src[i] === "\n")) i++;
      if (src.startsWith("---", i)) {
        const afterOpen = i + 3;
        const firstNl = src.indexOf("\n", afterOpen);
        if (firstNl !== -1) {
          let cursor = firstNl + 1;
          while (cursor < src.length) {
            const nl = src.indexOf("\n", cursor);
            const endLine = nl === -1 ? src.length : nl;
            const trimmed = src.slice(cursor, endLine).trim();
            if (trimmed === "---") {
              blocks.push(src.slice(firstNl + 1, cursor));
              searchFrom = endLine + 1;
              break;
            }
            if (nl === -1) break;
            cursor = nl + 1;
          }
        }
      }
    }

    const lower = src.toLowerCase();
    let pos = searchFrom;
    while (pos < lower.length) {
      const openIdx = lower.indexOf("<script", pos);
      if (openIdx === -1) break;
      const afterTag = lower.charCodeAt(openIdx + 7);
      // Must be whitespace, '>' or '/'
      if (afterTag !== 62 && afterTag !== 32 && afterTag !== 9 && afterTag !== 10 && afterTag !== 13 && afterTag !== 47) {
        pos = openIdx + 7;
        continue;
      }
      const tagEnd = lower.indexOf(">", openIdx + 7);
      if (tagEnd === -1) break;
      // Self-closing <script ... />
      if (lower.charCodeAt(tagEnd - 1) === 47) {
        pos = tagEnd + 1;
        continue;
      }
      const closeIdx = lower.indexOf("</script", tagEnd + 1);
      if (closeIdx === -1) {
        blocks.push(src.slice(tagEnd + 1));
        break;
      }
      blocks.push(src.slice(tagEnd + 1, closeIdx));
      const closeEnd = lower.indexOf(">", closeIdx + 8);
      pos = closeEnd === -1 ? lower.length : closeEnd + 1;
    }

    return blocks;
  }

  // =========================================================================
  // Linear-time JS/TS import/export scanner (zero backtracking regexes!)
  // =========================================================================
  const EXPR_BEFORE_REGEX_KEYWORDS = new Set([
    "return", "throw", "case", "default", "typeof", "void", "delete",
    "in", "instanceof", "new", "of", "await", "yield", "else", "do",
    "export", "import",
  ]);

  function isWs(ch) {
    return ch === 32 || ch === 9 || ch === 11 || ch === 12 || ch === 160 || ch === 0xFEFF;
  }

  function isNewline(ch) {
    return ch === 10 || ch === 13 || ch === 0x2028 || ch === 0x2029;
  }

  function isIdentStart(ch) {
    if ((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || ch === 95 || ch === 36) return true;
    if (ch >= 128 && ch !== 160 && ch !== 0xFEFF && ch !== 0x2028 && ch !== 0x2029) return true;
    return false;
  }

  function isIdentPart(ch) {
    return isIdentStart(ch) || (ch >= 48 && ch <= 57);
  }

  function scanJsTsBlock(code, outList) {
    const len = code.length;
    let i = code.charCodeAt(0) === 0xFEFF ? 1 : 0;
    let line = 1;
    let exprAllowed = true;
    const templateBraceStack = [];

    function readString(quote) {
      const startLine = line;
      i++; // skip opening quote
      let val = "";
      while (i < len) {
        const ch = code.charCodeAt(i);
        if (ch === quote) {
          i++;
          return { type: "string", value: val, line: startLine };
        }
        if (ch === 92) { // backslash
          i++;
          if (i >= len) break;
          const esc = code.charCodeAt(i);
          if (esc === 13) {
            line++;
            if (i + 1 < len && code.charCodeAt(i + 1) === 10) i++;
          } else if (esc === 10) {
            line++;
          } else if (esc === 110) val += "\n";
          else if (esc === 114) val += "\r";
          else if (esc === 116) val += "\t";
          else val += code[i];
          i++;
          continue;
        }
        if (ch === 10 || ch === 13) {
          // Unterminated string at end of line
          return { type: "string", value: val, line: startLine, unterminated: true };
        }
        val += code[i];
        i++;
      }
      return { type: "string", value: val, line: startLine, unterminated: true };
    }

    function readTemplateChunk(isStart) {
      const startLine = line;
      if (isStart) i++; // skip opening `
      let val = "";
      while (i < len) {
        const ch = code.charCodeAt(i);
        if (ch === 96) { // `
          i++;
          exprAllowed = false;
          if (isStart) {
            return { type: "string", value: val, line: startLine, isTemplate: true };
          }
          return { type: "template_tail", line: startLine };
        }
        if (ch === 92) { // \
          i++;
          if (i < len) {
            const esc = code.charCodeAt(i);
            if (esc === 10) line++;
            else if (esc === 13) {
              line++;
              if (i + 1 < len && code.charCodeAt(i + 1) === 10) i++;
            }
            val += code[i];
            i++;
          }
          continue;
        }
        if (ch === 36 && i + 1 < len && code.charCodeAt(i + 1) === 123) { // ${
          i += 2;
          templateBraceStack.push(0);
          exprAllowed = true;
          return { type: isStart ? "template_head" : "template_mid", line: startLine };
        }
        if (ch === 13) {
          line++;
          if (i + 1 < len && code.charCodeAt(i + 1) === 10) i++;
          val += "\n";
          i++;
          continue;
        }
        if (ch === 10) {
          line++;
          val += "\n";
          i++;
          continue;
        }
        val += code[i];
        i++;
      }
      exprAllowed = false;
      return { type: isStart ? "template_head" : "template_tail", line: startLine, unterminated: true };
    }

    function trySkipRegex() {
      const saveI = i;
      i++; // skip opening /
      let inClass = false;
      while (i < len) {
        const ch = code.charCodeAt(i);
        if (ch === 10 || ch === 13 || ch === 0x2028 || ch === 0x2029) {
          // Regex cannot span unescaped newline: roll back and treat as division.
          i = saveI;
          return false;
        }
        if (ch === 92) { // escape
          i++;
          if (i >= len || isNewline(code.charCodeAt(i))) {
            i = saveI;
            return false;
          }
          i++;
          continue;
        }
        if (ch === 91) { // [
          inClass = true;
          i++;
          continue;
        }
        if (ch === 93 && inClass) { // ]
          inClass = false;
          i++;
          continue;
        }
        if (ch === 47 && !inClass) { // closing /
          i++;
          while (i < len && isIdentPart(code.charCodeAt(i))) i++;
          exprAllowed = false;
          return true;
        }
        i++;
      }
      i = saveI;
      return false;
    }

    function nextToken() {
      while (i < len) {
        const ch = code.charCodeAt(i);
        if (isWs(ch)) { i++; continue; }
        if (ch === 13) {
          line++;
          i++;
          if (i < len && code.charCodeAt(i) === 10) i++;
          continue;
        }
        if (ch === 10 || ch === 0x2028 || ch === 0x2029) {
          line++;
          i++;
          continue;
        }
        // Shebang at start of file
        if (ch === 35 && i === 0 && i + 1 < len && code.charCodeAt(i + 1) === 33) {
          i += 2;
          while (i < len && !isNewline(code.charCodeAt(i))) i++;
          continue;
        }
        // Comments or regex or division
        if (ch === 47) { // /
          const next = i + 1 < len ? code.charCodeAt(i + 1) : -1;
          if (next === 47) { // //
            i += 2;
            while (i < len && !isNewline(code.charCodeAt(i))) i++;
            continue;
          }
          if (next === 42) { // /*
            i += 2;
            while (i < len) {
              const c = code.charCodeAt(i);
              if (c === 42 && i + 1 < len && code.charCodeAt(i + 1) === 47) {
                i += 2;
                break;
              }
              if (c === 13) {
                line++;
                if (i + 1 < len && code.charCodeAt(i + 1) === 10) i++;
              } else if (c === 10) {
                line++;
              }
              i++;
            }
            continue;
          }
          if (exprAllowed && trySkipRegex()) {
            return { type: "regex", line };
          }
          i++;
          exprAllowed = true;
          return { type: "punct", value: "/", line };
        }

        // Strings
        if (ch === 34 || ch === 39) { // " or '
          const tok = readString(ch);
          exprAllowed = false;
          return tok;
        }

        // Template literal
        if (ch === 96) { // `
          return readTemplateChunk(true);
        }

        // Template brace tracking
        if (ch === 123) { // {
          if (templateBraceStack.length > 0) {
            templateBraceStack[templateBraceStack.length - 1]++;
          }
          i++;
          exprAllowed = true;
          return { type: "punct", value: "{", line };
        }
        if (ch === 125) { // }
          i++;
          if (templateBraceStack.length > 0) {
            const top = templateBraceStack[templateBraceStack.length - 1];
            if (top === 0) {
              templateBraceStack.pop();
              return readTemplateChunk(false);
            }
            templateBraceStack[templateBraceStack.length - 1] = top - 1;
          }
          exprAllowed = true;
          return { type: "punct", value: "}", line };
        }

        // Numbers
        if ((ch >= 48 && ch <= 57) || (ch === 46 && i + 1 < len && code.charCodeAt(i + 1) >= 48 && code.charCodeAt(i + 1) <= 57)) {
          const startLine = line;
          i++;
          while (i < len) {
            const c = code.charCodeAt(i);
            if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 46) {
              i++;
            } else {
              break;
            }
          }
          exprAllowed = false;
          return { type: "number", line: startLine };
        }

        // Identifiers / keywords
        if (isIdentStart(ch)) {
          const start = i;
          const startLine = line;
          i++;
          while (i < len && isIdentPart(code.charCodeAt(i))) i++;
          const value = code.slice(start, i);
          exprAllowed = EXPR_BEFORE_REGEX_KEYWORDS.has(value);
          return { type: "ident", value, line: startLine };
        }

        // Punctuators
        const startLine = line;
        // Handle =>, ++, --
        if (ch === 61 && i + 1 < len && code.charCodeAt(i + 1) === 62) { // =>
          i += 2;
          exprAllowed = true;
          return { type: "punct", value: "=>", line: startLine };
        }
        if ((ch === 43 || ch === 45) && i + 1 < len && code.charCodeAt(i + 1) === ch) { // ++ or --
          const v = code.slice(i, i + 2);
          i += 2;
          exprAllowed = false;
          return { type: "punct", value: v, line: startLine };
        }
        const p = code[i];
        i++;
        if (p === ")" || p === "]") {
          exprAllowed = false;
        } else {
          exprAllowed = true;
        }
        return { type: "punct", value: p, line: startLine };
      }
      return null;
    }

    // Streaming token lookahead buffer (1-token pushback)
    let buffered = null;
    function readTok() {
      if (buffered !== null) {
        const t = buffered;
        buffered = null;
        return t;
      }
      return nextToken();
    }
    function unreadTok(t) {
      buffered = t;
    }

    // Parse `{ a, type b as c }` after opening `{` has been consumed.
    // Returns { closed: boolean, allTypeOnly: boolean, count: number }
    function consumeNamedBraces() {
      let count = 0;
      let typeCount = 0;
      let atItemStart = true;
      let depth = 1;
      while (depth > 0) {
        const t = readTok();
        if (!t) return { closed: false, allTypeOnly: false, count };
        if (t.type === "punct" && t.value === "{") {
          depth++;
          continue;
        }
        if (t.type === "punct" && t.value === "}") {
          depth--;
          if (depth === 0) break;
          continue;
        }
        if (depth === 1) {
          if (t.type === "punct" && t.value === ",") {
            atItemStart = true;
          } else if (atItemStart) {
            atItemStart = false;
            if (t.type === "ident" && t.value === "type") {
              // Check if `type` is a modifier (`import { type Foo }`) or specifier (`import { type }` / `import { type as T }`)
              const peek = readTok();
              if (peek && peek.type === "ident" && peek.value !== "as") {
                count++;
                typeCount++;
              } else {
                count++;
                if (peek) unreadTok(peek);
              }
            } else {
              count++;
            }
          }
        }
      }
      return { closed: true, allTypeOnly: count > 0 && typeCount === count, count };
    }

    let prev = null;
    let tok = readTok();
    while (tok) {
      const prevIsDot = prev && prev.type === "punct" && prev.value === ".";
      const prevIsFnOrClass = prev && prev.type === "ident" && (prev.value === "function" || prev.value === "class");

      // ---- import ----
      if (!prevIsDot && !prevIsFnOrClass && tok.type === "ident" && tok.value === "import") {
        const importLine = tok.line;
        const t1 = readTok();
        if (!t1) break;

        // import.meta
        if (t1.type === "punct" && t1.value === ".") {
          prev = t1;
          tok = readTok();
          continue;
        }

        // Dynamic import(...)
        if (t1.type === "punct" && t1.value === "(") {
          const arg = readTok();
          if (!arg) break;
          if (arg.type === "string") {
            const after = readTok();
            if (after && after.type === "punct" && (after.value === ")" || after.value === ",")) {
              outList.push({ specifier: arg.value, kind: "dynamic", isTypeOnly: false, line: importLine });
            } else {
              outList.push({ specifier: null, kind: "dynamic-unresolved", isTypeOnly: false, line: importLine });
            }
            if (after) unreadTok(after);
          } else if (!(arg.type === "punct" && arg.value === ")")) {
            outList.push({ specifier: null, kind: "dynamic-unresolved", isTypeOnly: false, line: importLine });
            unreadTok(arg);
          }
          prev = t1;
          tok = readTok();
          continue;
        }

        // Side-effect import: import "mod"
        if (t1.type === "string") {
          outList.push({ specifier: t1.value, kind: "import", isTypeOnly: false, line: importLine });
          prev = t1;
          tok = readTok();
          continue;
        }

        // Standard / type-only import clause: import ... from "mod"
        if (t1.type === "ident" || (t1.type === "punct" && (t1.value === "{" || t1.value === "*"))) {
          let isTypeOnly = false;
          let hasDefaultOrStar = false;
          let bracesResult = null;
          let cur = t1;

          // Detect `import type ...` (but NOT `import type from "x"` or `import type, { a } from "x"`)
          if (cur.type === "ident" && cur.value === "type") {
            const next = readTok();
            if (next && (
              (next.type === "punct" && (next.value === "{" || next.value === "*")) ||
              (next.type === "ident" && next.value !== "from")
            )) {
              isTypeOnly = true;
              cur = next;
            } else {
              hasDefaultOrStar = true;
              if (next) unreadTok(next);
            }
          } else if (cur.type === "ident" || (cur.type === "punct" && cur.value === "*")) {
            hasDefaultOrStar = true;
          }

          // Walk import clause until `from "mod"` or statement boundary
          let guard = 0;
          let lastConsumed = tok;
          while (cur && guard < 200) {
            guard++;
            if (cur.type === "punct" && cur.value === "{") {
              bracesResult = consumeNamedBraces();
              lastConsumed = cur;
              cur = readTok();
              continue;
            }
            if (cur.type === "ident" && cur.value === "from") {
              const spec = readTok();
              if (spec && spec.type === "string") {
                const finalTypeOnly = isTypeOnly || (!hasDefaultOrStar && bracesResult !== null && bracesResult.allTypeOnly);
                outList.push({ specifier: spec.value, kind: "import", isTypeOnly: finalTypeOnly, line: importLine });
                lastConsumed = spec;
                break;
              }
              if (spec) unreadTok(spec);
              lastConsumed = cur;
              break;
            }
            if (cur.type === "punct" && (cur.value === ";" || cur.value === "=" || cur.value === ":" || cur.value === "(" || cur.value === ")")) {
              unreadTok(cur);
              break;
            }
            if (cur.type === "ident" && (cur.value === "import" || cur.value === "export" || cur.value === "const" || cur.value === "let" || cur.value === "var" || cur.value === "function" || cur.value === "class")) {
              unreadTok(cur);
              break;
            }
            lastConsumed = cur;
            cur = readTok();
          }
          prev = lastConsumed;
          tok = readTok();
          continue;
        }

        unreadTok(t1);
        prev = tok;
        tok = readTok();
        continue;
      }

      // ---- export ... from "mod" ----
      if (!prevIsDot && !prevIsFnOrClass && tok.type === "ident" && tok.value === "export") {
        const exportLine = tok.line;
        let t1 = readTok();
        if (!t1) break;
        let isTypeOnly = false;
        if (t1.type === "ident" && t1.value === "type") {
          const t2 = readTok();
          if (t2 && t2.type === "punct" && (t2.value === "{" || t2.value === "*")) {
            isTypeOnly = true;
            t1 = t2;
          } else {
            if (t2) unreadTok(t2);
            prev = t1;
            tok = readTok();
            continue;
          }
        }

        if (t1.type === "punct" && t1.value === "*") {
          let next = readTok();
          if (next && next.type === "ident" && next.value === "as") {
            const alias = readTok();
            next = alias ? readTok() : null;
          }
          if (next && next.type === "ident" && next.value === "from") {
            const spec = readTok();
            if (spec && spec.type === "string") {
              outList.push({ specifier: spec.value, kind: "export", isTypeOnly, line: exportLine });
              prev = spec;
              tok = readTok();
              continue;
            }
            if (spec) unreadTok(spec);
          } else if (next) {
            unreadTok(next);
          }
          prev = t1;
          tok = readTok();
          continue;
        }

        if (t1.type === "punct" && t1.value === "{") {
          const braces = consumeNamedBraces();
          const next = readTok();
          if (next && next.type === "ident" && next.value === "from") {
            const spec = readTok();
            if (spec && spec.type === "string") {
              outList.push({
                specifier: spec.value,
                kind: "export",
                isTypeOnly: isTypeOnly || braces.allTypeOnly,
                line: exportLine,
              });
              prev = spec;
              tok = readTok();
              continue;
            }
            if (spec) unreadTok(spec);
          } else if (next) {
            unreadTok(next);
          }
          prev = t1;
          tok = readTok();
          continue;
        }

        unreadTok(t1);
        prev = tok;
        tok = readTok();
        continue;
      }

      // ---- require(...) ----
      if (!prevIsDot && !prevIsFnOrClass && tok.type === "ident" && tok.value === "require") {
        const reqLine = tok.line;
        const t1 = readTok();
        if (!t1) break;
        if (t1.type === "punct" && t1.value === "(") {
          const arg = readTok();
          if (!arg) break;
          if (arg.type === "string") {
            const after = readTok();
            if (after && after.type === "punct" && after.value === ")") {
              outList.push({ specifier: arg.value, kind: "require", isTypeOnly: false, line: reqLine });
            } else {
              outList.push({ specifier: null, kind: "dynamic-unresolved", isTypeOnly: false, line: reqLine });
              if (after) unreadTok(after);
            }
          } else if (!(arg.type === "punct" && arg.value === ")")) {
            // Avoid false positives on method definitions like `require(x) { ... }`
            const after = readTok();
            const isMethodDef = arg.type === "ident" && after && after.type === "punct" && after.value === ")";
            if (isMethodDef) {
              const maybeBrace = readTok();
              if (!(maybeBrace && maybeBrace.type === "punct" && maybeBrace.value === "{")) {
                outList.push({ specifier: null, kind: "dynamic-unresolved", isTypeOnly: false, line: reqLine });
              }
              if (maybeBrace) unreadTok(maybeBrace);
            } else {
              outList.push({ specifier: null, kind: "dynamic-unresolved", isTypeOnly: false, line: reqLine });
              if (after) unreadTok(after);
            }
          }
          prev = t1;
          tok = readTok();
          continue;
        }
        unreadTok(t1);
      }

      prev = tok;
      tok = readTok();
    }
  }

  function scanImports(source, ext) {
    if (typeof source !== "string" || source.length === 0) return [];
    const normalizedExt = ext ? String(ext).toLowerCase() : ".js";
    const blocks = extractScriptBlocks(source, normalizedExt);
    const out = [];
    for (let b = 0; b < blocks.length; b++) {
      scanJsTsBlock(blocks[b], out);
    }
    return out;
  }

  // =========================================================================
  // Module specifier resolver
  // =========================================================================
  function buildResolverContext(filePaths, configFilesMap) {
    const fileSet = new Set();
    const lowerMap = new Map();
    const sorted = filePaths.slice().sort(compareStr);
    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      fileSet.add(p);
      const low = p.toLowerCase();
      if (!lowerMap.has(low)) lowerMap.set(low, []);
      lowerMap.get(low).push(p);
    }
    const caseCollisions = [];
    lowerMap.forEach((list, lowerPath) => {
      if (list.length > 1) {
        caseCollisions.push({ lowerPath, files: list.slice() });
      }
    });
    caseCollisions.sort((a, b) => compareStr(a.lowerPath, b.lowerPath));

    const tsConfig = loadTsConfigAliases(configFilesMap || new Map());
    return {
      fileSet,
      lowerMap,
      caseCollisions,
      tsConfig,
    };
  }

  function probePath(candidate, ctx) {
    const exactMatch = (p) => (ctx.fileSet.has(p) ? { target: p, caseMismatch: false } : null);
    const caseMatch = (p) => {
      const list = ctx.lowerMap.get(p.toLowerCase());
      return list && list.length > 0 ? { target: list[0], caseMismatch: true } : null;
    };

    const tryCandidate = (p) => exactMatch(p) || caseMatch(p);

    // 1. Exact path
    let hit = tryCandidate(candidate);
    if (hit) return hit;

    // 2. TypeScript ESM mapping (.js -> .ts/.tsx, .mjs -> .mts, .cjs -> .cts)
    const ext = getExtension(candidate);
    if (ext && TS_ESM_EXT_MAP[ext]) {
      const stem = candidate.slice(0, -ext.length);
      const alts = TS_ESM_EXT_MAP[ext];
      for (let i = 0; i < alts.length; i++) {
        hit = tryCandidate(stem + alts[i]);
        if (hit) return hit;
      }
    }

    // 3. Extensionless file probing
    for (let i = 0; i < PROBE_EXTENSIONS.length; i++) {
      hit = tryCandidate(candidate + PROBE_EXTENSIONS[i]);
      if (hit) return hit;
    }

    // 4. Directory index probing
    for (let i = 0; i < PROBE_EXTENSIONS.length; i++) {
      hit = tryCandidate(candidate + "/index" + PROBE_EXTENSIONS[i]);
      if (hit) return hit;
    }

    return null;
  }

  function extractPackageName(specifier) {
    const s = String(specifier || "");
    if (s.startsWith("node:")) return s;
    if (s.startsWith("@")) {
      const parts = s.split("/");
      if (parts.length >= 2 && parts[0].length > 1 && parts[1].length > 0) {
        return parts[0] + "/" + parts[1];
      }
      return s;
    }
    const slash = s.indexOf("/");
    return slash === -1 ? s : s.slice(0, slash);
  }

  function resolveImport(fromFile, rawSpecifier, ctx) {
    if (typeof rawSpecifier !== "string") {
      return { kind: "unresolved", reason: "dynamic", specifier: "" };
    }
    const trimmed = rawSpecifier.trim();
    if (!trimmed) {
      return { kind: "unresolved", reason: "empty", specifier: "" };
    }
    // Strip Vite/webpack query or hash suffixes (?url, ?raw, #section)
    const qIdx = trimmed.indexOf("?");
    const hIdx = trimmed.indexOf("#");
    let cut = trimmed.length;
    if (qIdx !== -1 && qIdx < cut) cut = qIdx;
    if (hIdx !== -1 && hIdx < cut) cut = hIdx;
    const spec = trimmed.slice(0, cut);
    if (!spec) {
      return { kind: "unresolved", reason: "empty", specifier: trimmed };
    }

    // Ignore URL imports (http://, https://, data:)
    if (/^(https?:|data:|file:)/i.test(spec)) {
      return { kind: "external", packageName: spec.split(":")[0] + "-url", specifier: trimmed };
    }

    const specExt = getExtension(spec);

    // 1. Relative specifier
    if (spec === "." || spec === ".." || spec.startsWith("./") || spec.startsWith("../")) {
      const joined = joinPosix(getDirname(fromFile), spec);
      if (joined === null) {
        return { kind: "unresolved", reason: "escapes_root", specifier: trimmed };
      }
      const hit = probePath(joined, ctx);
      if (hit) {
        return { kind: "internal", target: hit.target, caseMismatch: hit.caseMismatch, specifier: trimmed };
      }
      if (specExt && ASSET_EXTENSIONS.has(specExt)) {
        return { kind: "asset", specifier: trimmed };
      }
      return { kind: "unresolved", reason: "not_found", specifier: trimmed };
    }

    // 2. Root-relative specifier (/src/...)
    if (spec.startsWith("/")) {
      const joined = joinPosix("", spec.replace(/^\/+/, ""));
      if (joined) {
        const hit = probePath(joined, ctx);
        if (hit) {
          return { kind: "internal", target: hit.target, caseMismatch: hit.caseMismatch, specifier: trimmed };
        }
      }
      if (specExt && ASSET_EXTENSIONS.has(specExt)) {
        return { kind: "asset", specifier: trimmed };
      }
      return { kind: "unresolved", reason: "not_found", specifier: trimmed };
    }

    // 3. tsconfig / jsconfig paths aliases
    const ts = ctx.tsConfig;
    if (ts && ts.paths && ts.paths.length > 0) {
      for (let i = 0; i < ts.paths.length; i++) {
        const rule = ts.paths[i];
        let matched = false;
        let wildcardVal = "";
        if (!rule.hasStar) {
          matched = spec === rule.pattern;
        } else if (spec.startsWith(rule.prefix) && spec.endsWith(rule.suffix) && spec.length >= rule.prefix.length + rule.suffix.length) {
          matched = true;
          wildcardVal = spec.slice(rule.prefix.length, spec.length - rule.suffix.length);
        }
        if (matched) {
          for (let t = 0; t < rule.targets.length; t++) {
            const targetPattern = rule.targets[t];
            const mapped = rule.hasStar ? targetPattern.replace("*", wildcardVal) : targetPattern;
            const joined = joinPosix(ts.effectiveBase || "", mapped);
            if (joined === null) continue;
            const hit = probePath(joined, ctx);
            if (hit) {
              return { kind: "internal", target: hit.target, caseMismatch: hit.caseMismatch, specifier: trimmed };
            }
          }
          if (specExt && ASSET_EXTENSIONS.has(specExt)) {
            return { kind: "asset", specifier: trimmed };
          }
          return { kind: "unresolved", reason: "alias_not_found", specifier: trimmed };
        }
      }
    }

    // 4. tsconfig baseUrl resolution
    if (ts && ts.baseUrl !== null) {
      const joined = joinPosix(ts.baseUrl, spec);
      if (joined !== null) {
        const hit = probePath(joined, ctx);
        if (hit) {
          return { kind: "internal", target: hit.target, caseMismatch: hit.caseMismatch, specifier: trimmed };
        }
      }
    }

    // 5. Bare package import -> external dependency
    return {
      kind: "external",
      packageName: extractPackageName(spec),
      specifier: trimmed,
    };
  }

  // =========================================================================
  // Iterative Tarjan SCC + Cycle Path Extraction (zero recursion!)
  // =========================================================================
  function findCyclesIterative(nodeIds, adjLists, maxCycles) {
    const N = nodeIds.length;
    const cap = typeof maxCycles === "number" && maxCycles > 0 ? maxCycles : LIMITS.MAX_CYCLES_REPORTED;
    const index = new Int32Array(N);
    index.fill(-1);
    const lowlink = new Int32Array(N);
    const onStack = new Uint8Array(N);
    const tarjanStack = [];
    const frameV = [];
    const frameE = [];
    let currentIndex = 0;
    const sccs = [];

    for (let start = 0; start < N; start++) {
      if (index[start] !== -1) continue;
      index[start] = lowlink[start] = currentIndex++;
      tarjanStack.push(start);
      onStack[start] = 1;
      frameV.push(start);
      frameE.push(0);

      while (frameV.length > 0) {
        const top = frameV.length - 1;
        const v = frameV[top];
        const ei = frameE[top];
        const neighbors = adjLists[v];

        if (ei < neighbors.length) {
          frameE[top] = ei + 1;
          const w = neighbors[ei];
          if (index[w] === -1) {
            index[w] = lowlink[w] = currentIndex++;
            tarjanStack.push(w);
            onStack[w] = 1;
            frameV.push(w);
            frameE.push(0);
          } else if (onStack[w]) {
            if (index[w] < lowlink[v]) lowlink[v] = index[w];
          }
        } else {
          frameV.pop();
          frameE.pop();
          if (lowlink[v] === index[v]) {
            const comp = [];
            while (true) {
              const w = tarjanStack.pop();
              onStack[w] = 0;
              comp.push(w);
              if (w === v) break;
            }
            sccs.push(comp);
          }
          if (frameV.length > 0) {
            const parent = frameV[frameV.length - 1];
            if (lowlink[v] < lowlink[parent]) lowlink[parent] = lowlink[v];
          }
        }
      }
    }

    // Identify all cyclic nodes and cyclic edges across all SCCs
    const sccOfNode = new Int32Array(N);
    sccOfNode.fill(-1);
    const cyclicNodeSet = new Set();
    const cyclicEdgeSet = new Set();
    const cyclicSccs = [];
    const selfLoops = [];

    for (let s = 0; s < sccs.length; s++) {
      const comp = sccs[s];
      comp.sort((a, b) => a - b);
      if (comp.length === 1) {
        const u = comp[0];
        const nbrs = adjLists[u];
        for (let k = 0; k < nbrs.length; k++) {
          if (nbrs[k] === u) {
            cyclicNodeSet.add(nodeIds[u]);
            cyclicEdgeSet.add(nodeIds[u] + "\0" + nodeIds[u]);
            selfLoops.push(u);
            break;
          }
        }
      } else if (comp.length > 1) {
        const sccIdx = cyclicSccs.length;
        cyclicSccs.push(comp);
        for (let k = 0; k < comp.length; k++) {
          sccOfNode[comp[k]] = sccIdx;
          cyclicNodeSet.add(nodeIds[comp[k]]);
        }
      }
    }

    // Sort cyclicSccs deterministically by their smallest node index
    cyclicSccs.sort((a, b) => a[0] - b[0]);
    // Re-index sccOfNode after sorting
    for (let s = 0; s < cyclicSccs.length; s++) {
      const comp = cyclicSccs[s];
      for (let k = 0; k < comp.length; k++) {
        sccOfNode[comp[k]] = s;
      }
    }

    // Collect every edge strictly within a cyclic SCC
    for (let s = 0; s < cyclicSccs.length; s++) {
      const comp = cyclicSccs[s];
      for (let k = 0; k < comp.length; k++) {
        const u = comp[k];
        const nbrs = adjLists[u];
        for (let j = 0; j < nbrs.length; j++) {
          const v = nbrs[j];
          if (sccOfNode[v] === s) {
            cyclicEdgeSet.add(nodeIds[u] + "\0" + nodeIds[v]);
          }
        }
      }
    }

    // Extract concrete ordered cycle paths iteratively
    const cycles = [];
    const seenCycleKeys = new Set();
    let overflowCount = 0;

    function canonicalizeCycle(indices) {
      let minPos = 0;
      for (let k = 1; k < indices.length; k++) {
        if (indices[k] < indices[minPos]) minPos = k;
      }
      const rotated = [];
      for (let k = 0; k < indices.length; k++) {
        rotated.push(indices[(minPos + k) % indices.length]);
      }
      return rotated;
    }

    function addCycle(indices) {
      const rot = canonicalizeCycle(indices);
      const key = rot.join(",");
      if (seenCycleKeys.has(key)) return false;
      seenCycleKeys.add(key);
      if (cycles.length < cap) {
        const pathNames = rot.map((idx) => nodeIds[idx]);
        pathNames.push(nodeIds[rot[0]]);
        cycles.push(pathNames);
      } else {
        overflowCount++;
      }
      return true;
    }

    // 1. Self-imports (including any inside multi-node SCCs)
    for (let u = 0; u < N; u++) {
      const nbrs = adjLists[u];
      for (let k = 0; k < nbrs.length; k++) {
        if (nbrs[k] === u) {
          addCycle([u]);
          break;
        }
      }
    }

    // 2. Multi-node SCCs via iterative BFS per uncovered SCC edge
    const visitStamp = new Int32Array(N);
    const parentArr = new Int32Array(N);
    let stamp = 0;
    const bfsQueue = new Int32Array(N);
    const coveredEdges = new Set();
    const MAX_SEARCH_CYCLES = cap + 50;

    for (let s = 0; s < cyclicSccs.length; s++) {
      const comp = cyclicSccs[s];
      for (let k = 0; k < comp.length; k++) {
        const u = comp[k];
        const nbrs = adjLists[u];
        for (let j = 0; j < nbrs.length; j++) {
          const v = nbrs[j];
          if (v === u || sccOfNode[v] !== s) continue;
          const edgeKey = u + "," + v;
          if (coveredEdges.has(edgeKey)) continue;

          if (seenCycleKeys.size >= MAX_SEARCH_CYCLES) {
            overflowCount++;
            coveredEdges.add(edgeKey);
            continue;
          }

          // Iterative BFS from v to u restricted to SCC s
          stamp++;
          let qHead = 0;
          let qTail = 0;
          visitStamp[v] = stamp;
          parentArr[v] = -1;
          bfsQueue[qTail++] = v;
          let found = false;

          while (qHead < qTail) {
            const cur = bfsQueue[qHead++];
            const curNbrs = adjLists[cur];
            for (let m = 0; m < curNbrs.length; m++) {
              const nxt = curNbrs[m];
              if (sccOfNode[nxt] !== s) continue;
              if (nxt === u) {
                parentArr[u] = cur;
                found = true;
                break;
              }
              if (visitStamp[nxt] !== stamp) {
                visitStamp[nxt] = stamp;
                parentArr[nxt] = cur;
                bfsQueue[qTail++] = nxt;
              }
            }
            if (found) break;
          }

          if (found) {
            // Reconstruct path u -> v -> ... -> u
            const rev = [];
            let cur = u;
            while (cur !== -1) {
              rev.push(cur);
              if (cur === v) break;
              cur = parentArr[cur];
            }
            rev.reverse(); // [v, ..., u]
            // Rotate so u is first: [u, v, ...]
            const cycleIndices = [u];
            for (let r = 0; r < rev.length - 1; r++) {
              cycleIndices.push(rev[r]);
            }
            // Mark all edges in this cycle as covered
            for (let r = 0; r < cycleIndices.length; r++) {
              const a = cycleIndices[r];
              const b = cycleIndices[(r + 1) % cycleIndices.length];
              coveredEdges.add(a + "," + b);
            }
            addCycle(cycleIndices);
          } else {
            coveredEdges.add(edgeKey);
          }
        }
      }
    }

    return {
      cycles,
      cyclesOverflow: overflowCount,
      totalCyclesFound: cycles.length + overflowCount,
      cyclicNodeSet,
      cyclicEdgeSet,
      sccCount: cyclicSccs.length + selfLoops.length,
    };
  }

  // =========================================================================
  // Entry point & folder classification
  // =========================================================================
  function classifyFileRole(filePath) {
    const clean = String(filePath || "");
    const parts = clean.split("/");
    const fileName = parts[parts.length - 1] || "";
    const lowerName = fileName.toLowerCase();
    const dot = lowerName.lastIndexOf(".");
    const stem = dot > 0 ? lowerName.slice(0, dot) : lowerName;

    const isTestOrStory =
      /\.(test|spec|stories|story|e2e|cy)$/.test(stem) ||
      parts.slice(0, -1).some((seg) => TEST_OR_STORY_DIRS.has(seg.toLowerCase()));

    const isConfig =
      /\.config$/.test(stem) ||
      stem === "config" ||
      lowerName.startsWith("vite.config.") ||
      lowerName.startsWith("next.config.") ||
      lowerName.startsWith("astro.config.") ||
      lowerName.startsWith("webpack.config.") ||
      lowerName.startsWith("tailwind.config.") ||
      lowerName.startsWith("eslint.config.") ||
      lowerName.startsWith("jest.config.") ||
      lowerName.startsWith("vitest.config.") ||
      lowerName.startsWith("playwright.config.");

    let entryReason = null;
    if (isTestOrStory) {
      entryReason = "test or story file";
    } else if (isConfig) {
      entryReason = "config file";
    } else if (ENTRY_BASENAMES.has(stem)) {
      entryReason = "entry file name";
    } else if (parts.slice(0, -1).some((seg) => ENTRY_DIRS.has(seg.toLowerCase()))) {
      entryReason = "page, route or script folder";
    }

    return {
      isLikelyEntryPoint: entryReason !== null,
      entryReason,
      isTestOrConfig: isTestOrStory || isConfig,
    };
  }

  function getFolderGroup(filePath) {
    const parts = String(filePath || "").split("/").filter(Boolean);
    if (parts.length <= 1) return "(root)";
    if ((parts[0] === "src" || parts[0] === "app" || parts[0] === "packages") && parts.length >= 3) {
      return parts[0] + "/" + parts[1];
    }
    return parts[0];
  }

  function getTopFolder(filePath) {
    const parts = String(filePath || "").split("/").filter(Boolean);
    return parts.length <= 1 ? "(root)" : parts[0];
  }

  // =========================================================================
  // Main project analyzer
  // =========================================================================
  function analyzeProject(rawFiles, options) {
    const opts = options || {};
    const limits = Object.assign({}, LIMITS, opts.limits || {});
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
    const startTime = Date.now();

    function checkTime() {
      if (Date.now() - startTime >= limits.TIME_BUDGET_MS) {
        throw makeError("LIMIT_TIME", "Project too large, try a sub folder.");
      }
    }

    if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
      throw makeError("EMPTY_INPUT", "No files were found. Drop a project folder or .zip archive with JavaScript or TypeScript files.");
    }

    // Normalize paths and strip single shared top-level folder
    const normalizedInput = [];
    for (let i = 0; i < rawFiles.length; i++) {
      const f = rawFiles[i];
      if (!f || typeof f.path !== "string") continue;
      const p = normalizeRelativePath(f.path);
      if (!p) continue;
      normalizedInput.push({
        path: p,
        text: f.text,
        bytes: typeof f.bytes === "number" ? f.bytes : (typeof f.text === "string" ? f.text.length : 0),
      });
    }

    if (normalizedInput.length === 0) {
      throw makeError("EMPTY_INPUT", "No readable files were found in the selection.");
    }

    const stripped = opts.keepRootFolder ? normalizedInput : stripCommonRoot(normalizedInput);

    // Filter files, enforce hard limits
    const sourceFiles = [];
    const configFilesMap = new Map();
    const skipped = { ignored: 0, binary: 0, minified: 0, unsupported: 0 };
    let totalBytes = 0;

    for (let i = 0; i < stripped.length; i++) {
      if ((i & 63) === 0) checkTime();
      const entry = stripped[i];
      if (shouldIgnorePath(entry.path)) {
        skipped.ignored++;
        continue;
      }
      const isCfg = isConfigFilePath(entry.path);
      const isSrc = !isCfg && isSupportedSourcePath(entry.path);
      if (!isCfg && !isSrc) {
        skipped.unsupported++;
        continue;
      }
      if (entry.bytes > limits.MAX_FILE_BYTES) {
        throw makeError(
          "LIMIT_FILE_SIZE",
          "A file exceeds the " + (limits.MAX_FILE_BYTES / 1048576).toFixed(1) + " MB single-file limit: " + sanitizeDisplayText(entry.path, 80)
        );
      }
      totalBytes += entry.bytes;
      if (totalBytes > limits.MAX_TOTAL_BYTES) {
        throw makeError(
          "LIMIT_TOTAL_SIZE",
          "Project exceeds the " + Math.round(limits.MAX_TOTAL_BYTES / 1048576) + " MB total read limit. Try a smaller subfolder."
        );
      }
      if (isCfg) {
        if (typeof entry.text === "string") {
          configFilesMap.set(entry.path, entry.text);
        }
        continue;
      }
      if (sourceFiles.length >= limits.MAX_FILES) {
        throw makeError(
          "LIMIT_FILES",
          "Project exceeds the " + limits.MAX_FILES.toLocaleString("en-US") + " file limit. Try analyzing one package or subfolder."
        );
      }
      const check = isBinaryOrMinifiedContent(entry.text);
      if (check.skip) {
        if (check.reason === "binary") skipped.binary++;
        else skipped.minified++;
        continue;
      }
      sourceFiles.push(entry);
    }

    if (sourceFiles.length === 0) {
      throw makeError(
        "NO_SUPPORTED_FILES",
        "No supported JavaScript or TypeScript source files (.js, .ts, .jsx, .tsx, .mjs, .cjs, .vue, .svelte, .astro) were found."
      );
    }

    // Deduplicate source files by normalized path (keep first deterministically)
    sourceFiles.sort((a, b) => compareStr(a.path, b.path));
    const uniqueFiles = [];
    const seenPaths = new Set();
    for (let i = 0; i < sourceFiles.length; i++) {
      if (!seenPaths.has(sourceFiles[i].path)) {
        seenPaths.add(sourceFiles[i].path);
        uniqueFiles.push(sourceFiles[i]);
      }
    }

    const nodeIds = uniqueFiles.map((f) => f.path);
    const idToIndex = new Map();
    for (let i = 0; i < nodeIds.length; i++) idToIndex.set(nodeIds[i], i);

    const resolverCtx = buildResolverContext(nodeIds, configFilesMap);

    // Scan and resolve imports
    const edgeMap = new Map(); // key "src\0tgt" -> edge obj
    const adjSets = Array.from({ length: nodeIds.length }, () => new Set());
    const unresolvedImports = [];
    const externalCounts = new Map(); // pkg -> Set of importing files
    const externalByNode = Array.from({ length: nodeIds.length }, () => new Set());
    const caseMismatchWarnings = [];
    let totalRawImports = 0;
    let dynamicUnresolvedCount = 0;

    for (let i = 0; i < uniqueFiles.length; i++) {
      if ((i & 31) === 0) {
        checkTime();
        if (onProgress) {
          onProgress({ phase: "scanning", current: i + 1, total: uniqueFiles.length });
        }
      }
      const file = uniqueFiles[i];
      const ext = getExtension(file.path);
      const scanned = scanImports(file.text, ext);

      for (let j = 0; j < scanned.length; j++) {
        const imp = scanned[j];
        totalRawImports++;

        if (imp.kind === "dynamic-unresolved") {
          dynamicUnresolvedCount++;
          if (unresolvedImports.length < 200) {
            unresolvedImports.push({
              source: file.path,
              specifier: "(dynamic expression)",
              reason: "dynamic",
              line: imp.line,
            });
          }
          continue;
        }

        const resolved = resolveImport(file.path, imp.specifier, resolverCtx);
        if (resolved.kind === "internal") {
          const targetIdx = idToIndex.get(resolved.target);
          if (targetIdx === undefined) continue;
          if (resolved.caseMismatch && caseMismatchWarnings.length < 50) {
            caseMismatchWarnings.push({
              source: file.path,
              specifier: imp.specifier,
              target: resolved.target,
              line: imp.line,
            });
          }
          adjSets[i].add(targetIdx);
          const edgeKey = file.path + "\0" + resolved.target;
          const existing = edgeMap.get(edgeKey);
          if (existing) {
            existing.count++;
            if (!imp.isTypeOnly) existing.isTypeOnly = false;
            if (imp.kind === "dynamic") existing.isDynamic = true;
          } else {
            edgeMap.set(edgeKey, {
              source: file.path,
              target: resolved.target,
              isTypeOnly: Boolean(imp.isTypeOnly),
              isDynamic: imp.kind === "dynamic",
              count: 1,
              isCycle: false,
            });
          }
        } else if (resolved.kind === "external") {
          const pkg = resolved.packageName;
          if (!externalCounts.has(pkg)) externalCounts.set(pkg, new Set());
          externalCounts.get(pkg).add(file.path);
          externalByNode[i].add(pkg);
        } else if (resolved.kind === "unresolved") {
          if (unresolvedImports.length < 200) {
            unresolvedImports.push({
              source: file.path,
              specifier: resolved.specifier || imp.specifier || "",
              reason: resolved.reason || "not_found",
              line: imp.line,
            });
          }
        }
      }
    }

    checkTime();
    if (onProgress) onProgress({ phase: "graph", current: uniqueFiles.length, total: uniqueFiles.length });

    // Build deterministic sorted adjacency arrays
    const adjLists = adjSets.map((set) => Array.from(set).sort((a, b) => a - b));
    const inDegree = new Int32Array(nodeIds.length);
    const outDegree = new Int32Array(nodeIds.length);
    for (let u = 0; u < adjLists.length; u++) {
      outDegree[u] = adjLists[u].length;
      for (let k = 0; k < adjLists[u].length; k++) {
        inDegree[adjLists[u][k]]++;
      }
    }

    // Iterative Tarjan SCC & cycle path extraction
    const cycleInfo = findCyclesIterative(nodeIds, adjLists, limits.MAX_CYCLES_REPORTED);

    // Annotate edges with cycle flag
    const allEdges = Array.from(edgeMap.values());
    allEdges.sort((a, b) => compareStr(a.source, b.source) || compareStr(a.target, b.target));
    for (let i = 0; i < allEdges.length; i++) {
      const e = allEdges[i];
      if (cycleInfo.cyclicEdgeSet.has(e.source + "\0" + e.target)) {
        e.isCycle = true;
      }
    }

    // Assign folder colours deterministically
    const folderSet = new Set();
    for (let i = 0; i < nodeIds.length; i++) folderSet.add(getTopFolder(nodeIds[i]));
    const folders = Array.from(folderSet).sort(compareStr);
    const folderColorMap = {};
    for (let i = 0; i < folders.length; i++) {
      folderColorMap[folders[i]] = FOLDER_PALETTE[i % FOLDER_PALETTE.length];
    }

    // Build node objects
    const nodes = [];
    const unusedFiles = [];
    for (let i = 0; i < nodeIds.length; i++) {
      const id = nodeIds[i];
      const role = classifyFileRole(id);
      const topFolder = getTopFolder(id);
      const folderGroup = getFolderGroup(id);
      const inDeg = inDegree[i];
      const outDeg = outDegree[i];
      const isUnused = inDeg === 0;
      const inCycle = cycleInfo.cyclicNodeSet.has(id);
      const node = {
        id,
        label: getBasename(id),
        displayName: sanitizeDisplayText(id, limits.MAX_DISPLAY_NAME_LEN),
        folder: topFolder,
        folderGroup,
        color: folderColorMap[topFolder],
        inDegree: inDeg,
        outDegree: outDeg,
        inCycle,
        isUnused,
        isLikelyEntryPoint: role.isLikelyEntryPoint,
        entryReason: role.entryReason,
        isTestOrConfig: role.isTestOrConfig,
        externalPackages: Array.from(externalByNode[i]).sort(compareStr),
      };
      nodes.push(node);
      if (isUnused) {
        unusedFiles.push({
          id,
          displayName: node.displayName,
          isLikelyEntryPoint: role.isLikelyEntryPoint,
          entryReason: role.entryReason,
          outDegree: outDeg,
        });
      }
    }

    // Sort unused files: non-entry candidates first, then entry points; stable by id
    unusedFiles.sort((a, b) => {
      if (a.isLikelyEntryPoint !== b.isLikelyEntryPoint) return a.isLikelyEntryPoint ? 1 : -1;
      return compareStr(a.id, b.id);
    });

    // Biggest hubs by incoming imports (stable ties!)
    const hubsByIn = nodes
      .filter((n) => n.inDegree > 0)
      .slice()
      .sort((a, b) => (b.inDegree - a.inDegree) || (b.outDegree - a.outDegree) || compareStr(a.id, b.id))
      .slice(0, 15)
      .map((n) => ({ id: n.id, displayName: n.displayName, inDegree: n.inDegree, outDegree: n.outDegree, inCycle: n.inCycle }));

    // Biggest hubs by outgoing imports (stable ties!)
    const hubsByOut = nodes
      .filter((n) => n.outDegree > 0)
      .slice()
      .sort((a, b) => (b.outDegree - a.outDegree) || (b.inDegree - a.inDegree) || compareStr(a.id, b.id))
      .slice(0, 15)
      .map((n) => ({ id: n.id, displayName: n.displayName, inDegree: n.inDegree, outDegree: n.outDegree, inCycle: n.inCycle }));

    // Top external packages (stable ties!)
    const externalPackages = [];
    externalCounts.forEach((set, pkg) => {
      externalPackages.push({
        name: pkg,
        displayName: sanitizeDisplayText(pkg, 80),
        importerCount: set.size,
      });
    });
    externalPackages.sort((a, b) => (b.importerCount - a.importerCount) || compareStr(a.name, b.name));

    // Edge display cap (prioritize cycle edges)
    let edges = allEdges;
    let edgesTruncated = 0;
    if (allEdges.length > limits.MAX_EDGES_SHOWN) {
      const prioritized = allEdges.slice().sort((a, b) => {
        if (a.isCycle !== b.isCycle) return a.isCycle ? -1 : 1;
        return compareStr(a.source, b.source) || compareStr(a.target, b.target);
      });
      edges = prioritized.slice(0, limits.MAX_EDGES_SHOWN);
      edgesTruncated = allEdges.length - limits.MAX_EDGES_SHOWN;
    }

    const autoFolderMode = nodes.length > limits.MAX_NODES_RENDER;
    const warnings = resolverCtx.tsConfig.warnings.slice();
    if (autoFolderMode) {
      warnings.push(
        "This project has " + nodes.length + " files (above the " + limits.MAX_NODES_RENDER +
        " file render cap), so the graph starts in folder summary mode."
      );
    }
    if (edgesTruncated > 0) {
      warnings.push("Showing " + edges.length + " of " + allEdges.length + " import edges (cycle edges kept first).");
    }

    return {
      summary: {
        filesScanned: nodes.length,
        importsFound: allEdges.length,
        rawImportStatements: totalRawImports,
        circularDependencies: cycleInfo.totalCyclesFound,
        filesInCycles: cycleInfo.cyclicNodeSet.size,
        unusedFiles: unusedFiles.length,
        unusedNonEntryFiles: unusedFiles.filter((u) => !u.isLikelyEntryPoint).length,
        externalPackages: externalPackages.length,
        unresolvedImports: unresolvedImports.length,
        dynamicUnresolved: dynamicUnresolvedCount,
        caseCollisions: resolverCtx.caseCollisions.length + caseMismatchWarnings.length,
        totalBytesRead: totalBytes,
        durationMs: Date.now() - startTime,
      },
      autoFolderMode,
      edgesTruncated,
      skipped,
      folders: folders.map((f) => ({ name: f, color: folderColorMap[f] })),
      nodes,
      edges,
      cycles: cycleInfo.cycles,
      cyclesOverflow: cycleInfo.cyclesOverflow,
      unusedFiles,
      hubsByIn,
      hubsByOut,
      externalPackages,
      unresolvedImports,
      caseCollisions: resolverCtx.caseCollisions,
      caseMismatchWarnings,
      warnings,
    };
  }

  // =========================================================================
  // Folder-level summary graph builder
  // =========================================================================
  function buildFolderGraph(analysis, filters) {
    const f = filters || {};
    const hideTypeOnly = Boolean(f.hideTypeOnly);
    const hideTests = Boolean(f.hideTests);
    const onlyCycles = Boolean(f.onlyCycles);

    const visibleNodeSet = new Set();
    const folderNodesMap = new Map();

    for (let i = 0; i < analysis.nodes.length; i++) {
      const n = analysis.nodes[i];
      if (hideTests && n.isTestOrConfig) continue;
      if (onlyCycles && !n.inCycle) continue;
      visibleNodeSet.add(n.id);
      const grp = n.folderGroup || getFolderGroup(n.id);
      if (!folderNodesMap.has(grp)) {
        folderNodesMap.set(grp, {
          id: grp,
          label: grp,
          displayName: sanitizeDisplayText(grp, LIMITS.MAX_DISPLAY_NAME_LEN),
          folder: n.folder,
          color: n.color,
          fileCount: 0,
          cycleFileCount: 0,
          unusedCount: 0,
          inDegree: 0,
          outDegree: 0,
          inCycle: false,
          isUnused: false,
          isFolderNode: true,
          files: [],
        });
      }
      const fn = folderNodesMap.get(grp);
      fn.fileCount++;
      if (n.inCycle) { fn.cycleFileCount++; fn.inCycle = true; }
      if (n.isUnused) fn.unusedCount++;
      fn.files.push(n.id);
    }

    const nodeToGroup = new Map();
    analysis.nodes.forEach((n) => nodeToGroup.set(n.id, n.folderGroup || getFolderGroup(n.id)));

    const edgeMap = new Map();
    for (let i = 0; i < analysis.edges.length; i++) {
      const e = analysis.edges[i];
      if (hideTypeOnly && e.isTypeOnly) continue;
      if (!visibleNodeSet.has(e.source) || !visibleNodeSet.has(e.target)) continue;
      const sg = nodeToGroup.get(e.source);
      const tg = nodeToGroup.get(e.target);
      if (!sg || !tg || sg === tg) continue;
      const key = sg + "\0" + tg;
      const existing = edgeMap.get(key);
      if (existing) {
        existing.count += e.count || 1;
        if (e.isCycle) existing.isCycle = true;
        if (!e.isTypeOnly) existing.isTypeOnly = false;
      } else {
        edgeMap.set(key, {
          source: sg,
          target: tg,
          count: e.count || 1,
          isCycle: Boolean(e.isCycle),
          isTypeOnly: Boolean(e.isTypeOnly),
        });
      }
    }

    const edges = Array.from(edgeMap.values());
    edges.sort((a, b) => compareStr(a.source, b.source) || compareStr(a.target, b.target));
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const sn = folderNodesMap.get(e.source);
      const tn = folderNodesMap.get(e.target);
      if (sn) sn.outDegree += e.count;
      if (tn) tn.inDegree += e.count;
    }

    const nodes = Array.from(folderNodesMap.values()).sort((a, b) => compareStr(a.id, b.id));
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].isUnused = nodes[i].inDegree === 0 && nodes[i].unusedCount === nodes[i].fileCount;
    }
    return { nodes, edges };
  }

  // =========================================================================
  // Deterministic force layout (Mulberry32 PRNG, bounded iterations, stops itself)
  // =========================================================================
  function createPrng(seed) {
    let s = seed >>> 0;
    return function nextRand() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function computeLayout(nodes, edges, options) {
    const opts = options || {};
    const width = opts.width || 1200;
    const height = opts.height || 760;
    const N = nodes.length;
    if (N === 0) {
      return { width, height, positions: {}, bounds: { minX: 0, maxX: width, minY: 0, maxY: height } };
    }

    const rand = createPrng(opts.seed || 20261211);
    const idToIdx = new Map();
    const x = new Float64Array(N);
    const y = new Float64Array(N);
    const dx = new Float64Array(N);
    const dy = new Float64Array(N);
    const radii = new Float64Array(N);
    const degree = new Int32Array(N);

    // Group initial positions by folder around a circle so clusters form naturally
    const folderList = [];
    const folderIndex = new Map();
    const nodeFolderIdx = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      idToIdx.set(nodes[i].id, i);
      radii[i] = nodeRadius(nodes[i]);
      const f = nodes[i].folder || "(root)";
      if (!folderIndex.has(f)) {
        folderIndex.set(f, folderList.length);
        folderList.push(f);
      }
      nodeFolderIdx[i] = folderIndex.get(f);
    }

    const edgePairs = [];
    for (let i = 0; i < edges.length; i++) {
      const u = idToIdx.get(edges[i].source);
      const v = idToIdx.get(edges[i].target);
      if (u !== undefined && v !== undefined && u !== v) {
        edgePairs.push(u, v);
        degree[u]++;
        degree[v]++;
      }
    }

    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.min(width, height) * (N > 80 ? 0.46 : (N > 25 ? 0.42 : 0.36));
    const folderCount = Math.max(1, folderList.length);

    for (let i = 0; i < N; i++) {
      const fi = nodeFolderIdx[i];
      const baseAngle = (fi / folderCount) * Math.PI * 2;
      const spread = (rand() - 0.5) * (Math.PI * 1.35 / folderCount);
      const ring = outerR * (0.28 + 0.72 * Math.sqrt((i + 1) / (N + 1)));
      x[i] = cx + Math.cos(baseAngle + spread) * ring + (rand() - 0.5) * 24;
      y[i] = cy + Math.sin(baseAngle + spread) * ring + (rand() - 0.5) * 24;
    }

    const area = width * height;
    const sizeScale = N > 80 ? 1.42 : (N > 30 ? 1.24 : 1.08);
    const k = Math.max(64, Math.sqrt(area / Math.max(1, N)) * 0.96 * sizeScale);
    const k2 = k * k;
    const repulsionFactor = N > 50 ? 1.65 : 1.35;
    const idealLinkLen = k * (N > 60 ? 1.18 : (N > 25 ? 1.05 : 0.9));
    const useFolderCluster = opts.clusterByFolder !== false && folderCount > 1;
    const iterations = opts.reducedMotion
      ? Math.min(85, Math.max(42, Math.round(115 - N * 0.16)))
      : Math.min(165, Math.max(60, Math.round(185 - N * 0.24)));
    let temp = Math.min(width, height) * 0.18;
    const cooling = Math.pow(0.012, 1 / Math.max(1, iterations));

    const folderSumX = new Float64Array(folderCount);
    const folderSumY = new Float64Array(folderCount);
    const folderCnt = new Int32Array(folderCount);

    for (let iter = 0; iter < iterations; iter++) {
      dx.fill(0);
      dy.fill(0);

      // Pairwise repulsion (exact for N <= 350; bounded stride if someone passes more)
      const step = N > 400 ? Math.ceil(N / 350) : 1;
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j += step) {
          let vx = x[i] - x[j];
          let vy = y[i] - y[j];
          let dist2 = vx * vx + vy * vy;
          if (dist2 < 1) {
            vx = (rand() - 0.5) * 2;
            vy = (rand() - 0.5) * 2;
            dist2 = vx * vx + vy * vy + 0.01;
          }
          const dist = Math.sqrt(dist2);
          const minSep = radii[i] + radii[j] + 24;
          const overlapBoost = dist < minSep ? 1.8 : 1;
          const force = (k2 / dist) * repulsionFactor * overlapBoost * step;
          const fx = (vx / dist) * force;
          const fy = (vy / dist) * force;
          dx[i] += fx;
          dy[i] += fy;
          dx[j] -= fx;
          dy[j] -= fy;
        }
      }

      // Edge spring attraction with longer rest length for larger graphs
      for (let e = 0; e < edgePairs.length; e += 2) {
        const u = edgePairs[e];
        const v = edgePairs[e + 1];
        const vx = x[u] - x[v];
        const vy = y[u] - y[v];
        const dist = Math.sqrt(vx * vx + vy * vy) || 0.01;
        const delta = dist - idealLinkLen;
        const force = delta > 0
          ? ((dist * dist) / Math.max(1, idealLinkLen * 1.4)) * 0.34
          : (delta * 0.14);
        const fx = (vx / dist) * force;
        const fy = (vy / dist) * force;
        dx[u] -= fx;
        dy[u] -= fy;
        dx[v] += fx;
        dy[v] += fy;
      }

      // Optional gentle folder cohesion pull
      if (useFolderCluster) {
        folderSumX.fill(0);
        folderSumY.fill(0);
        folderCnt.fill(0);
        for (let i = 0; i < N; i++) {
          const fi = nodeFolderIdx[i];
          folderSumX[fi] += x[i];
          folderSumY[fi] += y[i];
          folderCnt[fi]++;
        }
        for (let i = 0; i < N; i++) {
          const fi = nodeFolderIdx[i];
          if (folderCnt[fi] > 1) {
            const fcx = folderSumX[fi] / folderCnt[fi];
            const fcy = folderSumY[fi] / folderCnt[fi];
            dx[i] += (fcx - x[i]) * 0.025;
            dy[i] += (fcy - y[i]) * 0.025;
          }
        }
      }

      // Gentle center gravity (slightly stronger on disconnected nodes so outliers do not crush the main graph)
      for (let i = 0; i < N; i++) {
        const grav = degree[i] === 0 ? 0.065 : 0.024;
        dx[i] += (cx - x[i]) * grav;
        dy[i] += (cy - y[i]) * grav;
      }

      let maxMove = 0;
      for (let i = 0; i < N; i++) {
        const mag = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
        if (mag > 0) {
          const move = Math.min(mag, temp);
          x[i] += (dx[i] / mag) * move;
          y[i] += (dy[i] / mag) * move;
          if (move > maxMove) maxMove = move;
        }
      }

      temp *= cooling;
      if (maxMove < 0.25) break;
    }

    // Deterministic overlap-separation pass so circles do not pile on top of each other
    if (N > 1 && N <= 400) {
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < N; i++) {
          for (let j = i + 1; j < N; j++) {
            let vx = x[i] - x[j];
            let vy = y[i] - y[j];
            let dist = Math.sqrt(vx * vx + vy * vy);
            const minGap = radii[i] + radii[j] + 22;
            if (dist < minGap) {
              if (dist < 0.01) {
                vx = (i % 2 === 0 ? 1 : -1);
                vy = (j % 2 === 0 ? 1 : -1);
                dist = Math.SQRT2;
              }
              const push = (minGap - dist) * 0.5;
              const px = (vx / dist) * push;
              const py = (vy / dist) * push;
              x[i] += px;
              y[i] += py;
              x[j] -= px;
              y[j] -= py;
            }
          }
        }
      }
    }

    // Fit coordinates cleanly into [pad, width - pad] x [pad, height - pad]
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      if (x[i] - radii[i] < minX) minX = x[i] - radii[i];
      if (x[i] + radii[i] > maxX) maxX = x[i] + radii[i];
      if (y[i] - radii[i] < minY) minY = y[i] - radii[i];
      if (y[i] + radii[i] > maxY) maxY = y[i] + radii[i];
    }
    const pad = 52;
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scale = N === 1 ? 1 : Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const positions = {};
    let outMinX = Infinity, outMaxX = -Infinity, outMinY = Infinity, outMaxY = -Infinity;
    for (let i = 0; i < N; i++) {
      const px = Math.round((N === 1 ? cx : cx + (x[i] - midX) * scale) * 10) / 10;
      const py = Math.round((N === 1 ? cy : cy + (y[i] - midY) * scale) * 10) / 10;
      const r = radii[i];
      if (px - r < outMinX) outMinX = px - r;
      if (px + r > outMaxX) outMaxX = px + r;
      if (py - r < outMinY) outMinY = py - r;
      if (py + r > outMaxY) outMaxY = py + r;
      positions[nodes[i].id] = { x: px, y: py, r };
    }

    return {
      width,
      height,
      positions,
      bounds: {
        minX: Math.round(outMinX * 10) / 10,
        maxX: Math.round(outMaxX * 10) / 10,
        minY: Math.round(outMinY * 10) / 10,
        maxY: Math.round(outMaxY * 10) / 10,
      },
    };
  }

  function nodeRadius(node) {
    const weight = node.isFolderNode ? (node.fileCount || 1) : (node.inDegree || 0);
    return Math.round((7 + Math.min(21, Math.sqrt(weight) * 4.2)) * 10) / 10;
  }

  // =========================================================================
  // Export builders (SVG, Mermaid, JSON, plain-text summary)
  // =========================================================================
  function buildMermaidExport(analysis, options) {
    const opts = options || {};
    const nodes = opts.nodes || analysis.nodes;
    const edges = opts.edges || analysis.edges;
    const maxEdges = opts.maxEdges || LIMITS.MAX_EDGES_SHOWN;
    const lines = ["graph LR"];
    const idMap = new Map();

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const safeId = sanitizeMermaidId(n.id, i);
      idMap.set(n.id, safeId);
      const label = escapeMermaidLabel(n.id, LIMITS.MAX_DISPLAY_NAME_LEN);
      lines.push("  " + safeId + '["' + label + '"]');
    }

    const edgeCount = Math.min(edges.length, maxEdges);
    for (let i = 0; i < edgeCount; i++) {
      const e = edges[i];
      const s = idMap.get(e.source);
      const t = idMap.get(e.target);
      if (!s || !t) continue;
      const arrow = e.isCycle ? " ==> " : (e.isTypeOnly ? " -.-> " : " --> ");
      lines.push("  " + s + arrow + t);
    }

    if (edges.length > maxEdges) {
      lines.push("  %% Truncated " + (edges.length - maxEdges) + " additional edges");
    }

    return lines.join("\n") + "\n";
  }

  function buildSvgExport(nodes, edges, layout, options) {
    const opts = options || {};
    const width = (layout && layout.width) || 960;
    const height = (layout && layout.height) || 620;
    const positions = (layout && layout.positions) || {};
    const title = escapeXml(sanitizeDisplayText(opts.title || "Import Graph Visualizer", 100));

    const parts = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + title + '">',
      "  <title>" + title + "</title>",
      "  <defs>",
      '    <marker id="igv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 0 1 L 10 5 L 0 9 z" fill="#7aa6b8"/>',
      "    </marker>",
      '    <marker id="igv-arrow-cycle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
      '      <path d="M 0 1 L 10 5 L 0 9 z" fill="#ff7a7a"/>',
      "    </marker>",
      "  </defs>",
      '  <rect width="' + width + '" height="' + height + '" fill="#071520"/>',
      '  <g id="edges">',
    ];

    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const p1 = positions[e.source];
      const p2 = positions[e.target];
      if (!p1 || !p2) continue;
      if (e.source === e.target) {
        const r = p1.r || 10;
        const pathD = "M " + (p1.x + r) + " " + p1.y + " C " + (p1.x + r + 26) + " " + (p1.y - 26) + ", " + (p1.x - r) + " " + (p1.y - 32) + ", " + p1.x + " " + (p1.y - r);
        parts.push('    <path d="' + pathD + '" fill="none" stroke="#ff7a7a" stroke-width="2" marker-end="url(#igv-arrow-cycle)"/>');
        continue;
      }
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const r1 = (p1.r || 10) + 2;
      const r2 = (p2.r || 10) + 5;
      if (dist <= r1 + r2) continue;
      const x1 = Math.round((p1.x + (dx / dist) * r1) * 10) / 10;
      const y1 = Math.round((p1.y + (dy / dist) * r1) * 10) / 10;
      const x2 = Math.round((p2.x - (dx / dist) * r2) * 10) / 10;
      const y2 = Math.round((p2.y - (dy / dist) * r2) * 10) / 10;
      const stroke = e.isCycle ? "#ff7a7a" : "#4b7182";
      const sw = e.isCycle ? "2.1" : "1.15";
      const dash = e.isTypeOnly ? ' stroke-dasharray="4 3"' : "";
      const marker = e.isCycle ? "url(#igv-arrow-cycle)" : "url(#igv-arrow)";
      parts.push('    <line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + dash + ' marker-end="' + marker + '"/>');
    }

    parts.push("  </g>");
    parts.push('  <g id="nodes" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="11">');

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const p = positions[n.id];
      if (!p) continue;
      const r = p.r || 10;
      const fill = escapeXml(n.color || "#20d5bd");
      const opacity = n.isUnused ? "0.55" : "1";
      const stroke = n.inCycle ? "#ff7a7a" : (n.isUnused ? "#89a4b0" : "#071520");
      const sw = n.inCycle ? "3" : "1.5";
      const dash = n.isUnused ? ' stroke-dasharray="3 2"' : "";
      const label = escapeXml(sanitizeDisplayText(n.label || n.id, 40));
      parts.push('    <g opacity="' + opacity + '">');
      if (n.inCycle) {
        parts.push('      <circle cx="' + p.x + '" cy="' + p.y + '" r="' + (r + 4) + '" fill="none" stroke="#ff7a7a" stroke-width="1.5" stroke-dasharray="3 2"/>');
      }
      parts.push('      <circle cx="' + p.x + '" cy="' + p.y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + dash + "/>");
      parts.push('      <text x="' + p.x + '" y="' + Math.round((p.y + r + 13) * 10) / 10 + '" text-anchor="middle" fill="#e6f4f7">' + label + "</text>");
      parts.push("    </g>");
    }

    parts.push("  </g>");
    parts.push("</svg>");
    return parts.join("\n") + "\n";
  }

  function buildJsonExport(analysis) {
    const payload = {
      tool: "Import Graph Visualizer",
      url: "https://aisaaswithmustafa.com/tools/import-graph-visualizer.html",
      limits: LIMITS,
      summary: analysis.summary,
      cycles: analysis.cycles.map((c) => c.map((p) => sanitizeDisplayText(p, LIMITS.MAX_DISPLAY_NAME_LEN))),
      cyclesOverflow: analysis.cyclesOverflow,
      unusedFiles: analysis.unusedFiles.map((u) => ({
        id: sanitizeDisplayText(u.id, LIMITS.MAX_DISPLAY_NAME_LEN),
        isLikelyEntryPoint: u.isLikelyEntryPoint,
        entryReason: u.entryReason,
        outDegree: u.outDegree,
      })),
      hubsByIn: analysis.hubsByIn.map((h) => ({
        id: sanitizeDisplayText(h.id, LIMITS.MAX_DISPLAY_NAME_LEN),
        inDegree: h.inDegree,
        outDegree: h.outDegree,
        inCycle: h.inCycle,
      })),
      hubsByOut: analysis.hubsByOut.map((h) => ({
        id: sanitizeDisplayText(h.id, LIMITS.MAX_DISPLAY_NAME_LEN),
        inDegree: h.inDegree,
        outDegree: h.outDegree,
        inCycle: h.inCycle,
      })),
      unresolvedImports: analysis.unresolvedImports.map((u) => ({
        source: sanitizeDisplayText(u.source, LIMITS.MAX_DISPLAY_NAME_LEN),
        specifier: sanitizeDisplayText(u.specifier, LIMITS.MAX_DISPLAY_NAME_LEN),
        reason: u.reason,
        line: u.line,
      })),
      externalPackages: analysis.externalPackages.map((p) => ({
        name: sanitizeDisplayText(p.name, 80),
        importerCount: p.importerCount,
      })),
      caseCollisions: analysis.caseCollisions.map((c) => ({
        lowerPath: sanitizeDisplayText(c.lowerPath, LIMITS.MAX_DISPLAY_NAME_LEN),
        files: c.files.map((f) => sanitizeDisplayText(f, LIMITS.MAX_DISPLAY_NAME_LEN)),
      })),
      warnings: analysis.warnings.map((w) => sanitizeDisplayText(w, 240)),
      nodes: analysis.nodes.map((n) => ({
        id: sanitizeDisplayText(n.id, LIMITS.MAX_DISPLAY_NAME_LEN),
        folder: sanitizeDisplayText(n.folder, 80),
        inDegree: n.inDegree,
        outDegree: n.outDegree,
        inCycle: n.inCycle,
        isUnused: n.isUnused,
        isLikelyEntryPoint: n.isLikelyEntryPoint,
      })),
      edges: analysis.edges.map((e) => ({
        source: sanitizeDisplayText(e.source, LIMITS.MAX_DISPLAY_NAME_LEN),
        target: sanitizeDisplayText(e.target, LIMITS.MAX_DISPLAY_NAME_LEN),
        isTypeOnly: e.isTypeOnly,
        isCycle: e.isCycle,
        count: e.count,
      })),
    };
    return JSON.stringify(payload, null, 2) + "\n";
  }

  function toSafeNonNegInt(value) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  // Pure, structured-clone-safe report payload for same-origin postMessage hand-off.
  // Contains zero functions, zero DOM refs, and sanitizes every displayed string.
  function buildReportData(analysis, options) {
    const opts = options || {};
    const a = analysis || {};
    const s = a.summary || {};
    const sk = a.skipped || {};
    return {
      schemaVersion: 1,
      projectName: sanitizeDisplayText(opts.projectName || "Analyzed project", 80),
      generatedAt: sanitizeDisplayText(opts.generatedAt || new Date().toISOString(), 40),
      summary: {
        filesScanned: toSafeNonNegInt(s.filesScanned),
        importsFound: toSafeNonNegInt(s.importsFound),
        rawImportStatements: toSafeNonNegInt(s.rawImportStatements),
        circularDependencies: toSafeNonNegInt(s.circularDependencies),
        filesInCycles: toSafeNonNegInt(s.filesInCycles),
        unusedFiles: toSafeNonNegInt(s.unusedFiles),
        unusedNonEntryFiles: toSafeNonNegInt(s.unusedNonEntryFiles),
        externalPackages: toSafeNonNegInt(s.externalPackages),
        unresolvedImports: toSafeNonNegInt(s.unresolvedImports),
        dynamicUnresolved: toSafeNonNegInt(s.dynamicUnresolved),
        caseCollisions: toSafeNonNegInt(s.caseCollisions),
        totalBytesRead: toSafeNonNegInt(s.totalBytesRead),
        durationMs: toSafeNonNegInt(s.durationMs),
      },
      autoFolderMode: Boolean(a.autoFolderMode),
      edgesTruncated: toSafeNonNegInt(a.edgesTruncated),
      skipped: {
        minified: toSafeNonNegInt(sk.minified),
        binary: toSafeNonNegInt(sk.binary),
      },
      warnings: Array.isArray(a.warnings) ? a.warnings.slice(0, 50).map((w) => sanitizeDisplayText(w, 240)) : [],
      cycles: Array.isArray(a.cycles)
        ? a.cycles.slice(0, LIMITS.MAX_CYCLES_REPORTED).map((c) =>
            Array.isArray(c) ? c.map((p) => sanitizeDisplayText(p, LIMITS.MAX_DISPLAY_NAME_LEN)) : []
          )
        : [],
      cyclesOverflow: toSafeNonNegInt(a.cyclesOverflow),
      unusedFiles: Array.isArray(a.unusedFiles)
        ? a.unusedFiles.slice(0, LIMITS.MAX_FILES).map((u) => ({
            id: sanitizeDisplayText(u && u.id, LIMITS.MAX_DISPLAY_NAME_LEN),
            isLikelyEntryPoint: Boolean(u && u.isLikelyEntryPoint),
            entryReason: sanitizeDisplayText(u && u.entryReason, 60),
            outDegree: toSafeNonNegInt(u && u.outDegree),
          }))
        : [],
      hubsByIn: Array.isArray(a.hubsByIn)
        ? a.hubsByIn.slice(0, 15).map((h) => ({
            id: sanitizeDisplayText(h && h.id, LIMITS.MAX_DISPLAY_NAME_LEN),
            inDegree: toSafeNonNegInt(h && h.inDegree),
            outDegree: toSafeNonNegInt(h && h.outDegree),
            inCycle: Boolean(h && h.inCycle),
          }))
        : [],
      hubsByOut: Array.isArray(a.hubsByOut)
        ? a.hubsByOut.slice(0, 15).map((h) => ({
            id: sanitizeDisplayText(h && h.id, LIMITS.MAX_DISPLAY_NAME_LEN),
            inDegree: toSafeNonNegInt(h && h.inDegree),
            outDegree: toSafeNonNegInt(h && h.outDegree),
            inCycle: Boolean(h && h.inCycle),
          }))
        : [],
      unresolvedImports: Array.isArray(a.unresolvedImports)
        ? a.unresolvedImports.slice(0, 200).map((u) => ({
            source: sanitizeDisplayText(u && u.source, LIMITS.MAX_DISPLAY_NAME_LEN),
            specifier: sanitizeDisplayText(u && u.specifier, LIMITS.MAX_DISPLAY_NAME_LEN),
            reason: sanitizeDisplayText(u && u.reason, 40),
            line: toSafeNonNegInt(u && u.line),
          }))
        : [],
      caseCollisions: Array.isArray(a.caseCollisions)
        ? a.caseCollisions.slice(0, 50).map((c) => ({
            lowerPath: sanitizeDisplayText(c && c.lowerPath, LIMITS.MAX_DISPLAY_NAME_LEN),
            files: Array.isArray(c && c.files) ? c.files.slice(0, 10).map((f) => sanitizeDisplayText(f, LIMITS.MAX_DISPLAY_NAME_LEN)) : [],
          }))
        : [],
      externalPackages: Array.isArray(a.externalPackages)
        ? a.externalPackages.slice(0, 500).map((p) => ({
            name: sanitizeDisplayText(p && (p.name || p.displayName), 80),
            importerCount: toSafeNonNegInt(p && p.importerCount),
          }))
        : [],
      nodes: Array.isArray(a.nodes)
        ? a.nodes.slice(0, LIMITS.MAX_FILES).map((n) => ({
            id: sanitizeDisplayText(n && n.id, LIMITS.MAX_DISPLAY_NAME_LEN),
            folder: sanitizeDisplayText(n && n.folder, 80),
            inDegree: toSafeNonNegInt(n && n.inDegree),
            outDegree: toSafeNonNegInt(n && n.outDegree),
            inCycle: Boolean(n && n.inCycle),
            isUnused: Boolean(n && n.isUnused),
            isLikelyEntryPoint: Boolean(n && n.isLikelyEntryPoint),
          }))
        : [],
      edges: Array.isArray(a.edges)
        ? a.edges.slice(0, LIMITS.MAX_EDGES_SHOWN).map((e) => ({
            source: sanitizeDisplayText(e && e.source, LIMITS.MAX_DISPLAY_NAME_LEN),
            target: sanitizeDisplayText(e && e.target, LIMITS.MAX_DISPLAY_NAME_LEN),
            isTypeOnly: Boolean(e && e.isTypeOnly),
            isCycle: Boolean(e && e.isCycle),
            count: toSafeNonNegInt(e && e.count) || 1,
          }))
        : [],
    };
  }

  function validateReportPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    if (payload.schemaVersion !== 1) return null;
    if (typeof payload.projectName !== "string" || typeof payload.generatedAt !== "string") return null;
    const s = payload.summary;
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    const reqNums = ["filesScanned", "importsFound", "circularDependencies", "unusedFiles", "externalPackages", "unresolvedImports"];
    for (let i = 0; i < reqNums.length; i++) {
      const val = s[reqNums[i]];
      if (typeof val !== "number" || !Number.isFinite(val) || val < 0) return null;
    }
    const reqArrays = ["cycles", "unusedFiles", "hubsByIn", "hubsByOut", "unresolvedImports", "externalPackages", "caseCollisions", "warnings", "nodes", "edges"];
    for (let i = 0; i < reqArrays.length; i++) {
      if (!Array.isArray(payload[reqArrays[i]])) return null;
    }
    return buildReportData(payload, {
      projectName: payload.projectName,
      generatedAt: payload.generatedAt,
    });
  }

  function buildTextSummary(analysis) {
    const s = analysis.summary;
    const lines = [
      "Import Graph Summary",
      "Files scanned: " + s.filesScanned,
      "Internal imports: " + s.importsFound,
      "Circular dependencies: " + s.circularDependencies,
      "Files nobody imports: " + s.unusedFiles + " (" + s.unusedNonEntryFiles + " non-entry candidates)",
      "External packages: " + s.externalPackages,
      "Unresolved imports: " + s.unresolvedImports,
    ];
    if (analysis.cycles.length > 0) {
      lines.push("", "Top circular dependencies:");
      const top = analysis.cycles.slice(0, 5);
      for (let i = 0; i < top.length; i++) {
        lines.push("- " + top[i].map((p) => sanitizeDisplayText(p, 80)).join(" -> "));
      }
      if (analysis.cycles.length > 5 || analysis.cyclesOverflow > 0) {
        lines.push("- and " + ((analysis.cycles.length - 5) + analysis.cyclesOverflow) + " more");
      }
    }
    if (analysis.hubsByIn.length > 0) {
      lines.push("", "Biggest hubs (most imported):");
      const topHubs = analysis.hubsByIn.slice(0, 5);
      for (let i = 0; i < topHubs.length; i++) {
        const h = topHubs[i];
        lines.push("- " + sanitizeDisplayText(h.id, 80) + " (" + h.inDegree + " importers)");
      }
    }
    return lines.join("\n") + "\n";
  }

  // =========================================================================
  // Safe, hand-written ZIP reader (central directory only, streaming inflate)
  // =========================================================================
  function validateZipPath(rawName) {
    if (!rawName || typeof rawName !== "string") {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains an entry with an empty file name.");
    }
    if (rawName.indexOf("\u0000") !== -1) {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains a file name with a NUL byte and was rejected.");
    }
    if (rawName.indexOf("\\") !== -1) {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains a backslash path and was rejected for safety.");
    }
    if (rawName.startsWith("/")) {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains an absolute path and was rejected for safety.");
    }
    if (/^[a-zA-Z]:/.test(rawName)) {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains a drive-letter path and was rejected for safety.");
    }
    const isDir = rawName.endsWith("/");
    const trimmed = isDir ? rawName.slice(0, -1) : rawName;
    const rawSegs = trimmed.split("/");
    const cleanSegs = [];
    for (let i = 0; i < rawSegs.length; i++) {
      const seg = rawSegs[i];
      if (seg === "..") {
        throw makeError("ZIP_BAD_PATH", "This zip archive contains a parent-directory (..) path and was rejected for safety.");
      }
      if (seg === "" || seg === ".") continue;
      cleanSegs.push(seg);
    }
    if (!isDir && cleanSegs.length === 0) {
      throw makeError("ZIP_BAD_PATH", "This zip archive contains an invalid file path.");
    }
    return { normalized: cleanSegs.join("/"), isDir };
  }

  async function inflateRawLimited(compressedSlice, opts) {
    if (typeof DecompressionStream === "undefined") {
      throw makeError(
        "ZIP_UNSUPPORTED",
        "Your browser does not support native zip decompression (DecompressionStream). Please use the Choose folder button instead."
      );
    }
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();
    let writeErr = null;
    const writeTask = (async () => {
      try {
        const CHUNK = 65536;
        for (let off = 0; off < compressedSlice.length; off += CHUNK) {
          const end = Math.min(off + CHUNK, compressedSlice.length);
          await writer.write(compressedSlice.subarray(off, end));
        }
        await writer.close();
      } catch (err) {
        writeErr = err;
      }
    })();

    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        const value = res.value;
        if (value && value.byteLength) {
          total += value.byteLength;
          if (total >= opts.ratioMinBytes && (opts.compressedSize === 0 || (total / opts.compressedSize) > opts.maxRatio)) {
            throw makeError("ZIP_BOMB", "This zip file has an unsafe compression ratio and was stopped for safety.");
          }
          if (total > opts.maxEntryBytes) {
            throw makeError("ZIP_ENTRY_TOO_LARGE", "A file inside this zip exceeds the single-file size limit.");
          }
          if (opts.totalSoFar + total > opts.maxTotalBytes) {
            throw makeError("ZIP_TOTAL_TOO_LARGE", "This zip archive exceeds the total uncompressed size limit.");
          }
          if (total > opts.declaredSize) {
            throw makeError("ZIP_SIZE_MISMATCH", "A zip entry decompressed to more bytes than its header declared.");
          }
          chunks.push(value);
        }
      }
    } catch (err) {
      try { await reader.cancel(); } catch (_) {}
      try { await writer.abort(); } catch (_) {}
      await writeTask;
      if (err && err.code) throw err;
      throw makeError("ZIP_CORRUPT", "Could not decompress a file in this zip archive. The file may be corrupt.");
    }
    await writeTask;
    if (writeErr) {
      throw makeError("ZIP_CORRUPT", "Zip stream ended with corrupt compressed data.");
    }
    if (total !== opts.declaredSize) {
      throw makeError("ZIP_SIZE_MISMATCH", "A zip entry decompressed to a different size than its header declared.");
    }

    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    return out;
  }

  async function readZip(inputBytes, options) {
    const opts = options || {};
    const limits = Object.assign({}, LIMITS, opts.limits || {});
    const shouldInclude = typeof opts.shouldInclude === "function" ? opts.shouldInclude : null;
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;

    if (typeof DecompressionStream === "undefined" && !opts.allowStoredWithoutStream) {
      throw makeError(
        "ZIP_UNSUPPORTED",
        "Your browser does not support native zip decompression (DecompressionStream). Please use the Choose folder button instead."
      );
    }

    const bytes = inputBytes instanceof Uint8Array
      ? inputBytes
      : (inputBytes instanceof ArrayBuffer ? new Uint8Array(inputBytes) : null);
    if (!bytes || bytes.byteLength < 22) {
      throw makeError("ZIP_CORRUPT", "This file is too small to be a valid .zip archive.");
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // 1. Find End of Central Directory (EOCD: 0x06054b50)
    const minSearch = Math.max(0, bytes.byteLength - 65557);
    let eocdOffset = -1;
    for (let off = bytes.byteLength - 22; off >= minSearch; off--) {
      if (view.getUint32(off, true) === 0x06054b50) {
        const commentLen = view.getUint16(off + 20, true);
        if (off + 22 + commentLen === bytes.byteLength) {
          eocdOffset = off;
          break;
        }
      }
    }
    if (eocdOffset === -1) {
      throw makeError("ZIP_CORRUPT", "Could not find a valid zip directory. The archive may be truncated or corrupt.");
    }

    // Check for ZIP64 EOCD Locator right before EOCD (0x07064b50)
    if (eocdOffset >= 20 && view.getUint32(eocdOffset - 20, true) === 0x07064b50) {
      throw makeError("ZIP_64", "ZIP64 archives are not supported. Please extract the folder locally and use Choose folder.");
    }

    const diskNumber = view.getUint16(eocdOffset + 4, true);
    const cdStartDisk = view.getUint16(eocdOffset + 6, true);
    const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    if (
      diskNumber === 0xFFFF || cdStartDisk === 0xFFFF ||
      entriesOnDisk === 0xFFFF || totalEntries === 0xFFFF ||
      cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF
    ) {
      throw makeError("ZIP_64", "ZIP64 archives are not supported. Please extract the folder locally and use Choose folder.");
    }

    if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== totalEntries) {
      throw makeError("ZIP_MULTI_DISK", "Multi-disk zip archives are not supported.");
    }

    if (totalEntries > limits.ZIP_MAX_ENTRIES) {
      throw makeError(
        "ZIP_TOO_MANY_ENTRIES",
        "This zip contains " + totalEntries + " entries, exceeding the " + limits.ZIP_MAX_ENTRIES + " entry limit."
      );
    }

    if (cdOffset + cdSize > eocdOffset) {
      throw makeError("ZIP_CORRUPT", "The zip central directory points outside the file.");
    }

    const decoder = new TextDecoder("utf-8", { fatal: false });
    const parsedEntries = [];
    const seenFiles = new Set();
    let pos = cdOffset;
    const cdEnd = cdOffset + cdSize;

    // 2. Parse Central Directory entries only
    for (let idx = 0; idx < totalEntries; idx++) {
      if (pos + 46 > cdEnd) {
        throw makeError("ZIP_CORRUPT", "The zip central directory is truncated.");
      }
      if (view.getUint32(pos, true) !== 0x02014b50) {
        throw makeError("ZIP_CORRUPT", "Invalid central directory entry signature.");
      }
      const versionMadeBy = view.getUint16(pos + 4, true);
      const flags = view.getUint16(pos + 8, true);
      const method = view.getUint16(pos + 10, true);
      const compressedSize = view.getUint32(pos + 20, true);
      const uncompressedSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const diskStart = view.getUint16(pos + 34, true);
      const externalAttr = view.getUint32(pos + 38, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);

      if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0 || method === 99) {
        throw makeError("ZIP_ENCRYPTED", "Encrypted zip files are not supported. Extract the folder locally and use Choose folder.");
      }
      if (
        compressedSize === 0xFFFFFFFF || uncompressedSize === 0xFFFFFFFF ||
        localHeaderOffset === 0xFFFFFFFF || diskStart === 0xFFFF
      ) {
        throw makeError("ZIP_64", "ZIP64 entries are not supported. Extract the folder locally and use Choose folder.");
      }
      if (diskStart !== 0) {
        throw makeError("ZIP_MULTI_DISK", "Multi-disk zip entries are not supported.");
      }

      const entryEnd = pos + 46 + nameLen + extraLen + commentLen;
      if (entryEnd > cdEnd) {
        throw makeError("ZIP_CORRUPT", "A central directory entry extends past the directory end.");
      }

      // Inspect extra field for ZIP64 header (0x0001)
      let exPos = pos + 46 + nameLen;
      const exEnd = exPos + extraLen;
      while (exPos + 4 <= exEnd) {
        const headerId = view.getUint16(exPos, true);
        const dataLen = view.getUint16(exPos + 2, true);
        if (headerId === 0x0001) {
          throw makeError("ZIP_64", "ZIP64 entries are not supported. Extract the folder locally and use Choose folder.");
        }
        exPos += 4 + dataLen;
      }

      const rawName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      const pathCheck = validateZipPath(rawName);
      pos = entryEnd;

      if (pathCheck.isDir) continue;

      // Skip Unix symlinks / non-regular entries
      const hostOs = versionMadeBy >> 8;
      const unixType = (externalAttr >>> 16) & 0o170000;
      if (hostOs === 3 && unixType !== 0 && unixType !== 0o100000) {
        continue;
      }

      if (seenFiles.has(pathCheck.normalized)) {
        throw makeError("ZIP_DUPLICATE_PATH", "This zip archive contains duplicate file names after normalization and was rejected.");
      }
      seenFiles.add(pathCheck.normalized);

      parsedEntries.push({
        path: pathCheck.normalized,
        method,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
    }

    // 3. Extract included entries with streaming limit & size checks
    const files = [];
    let totalDecompressed = 0;
    let skippedCount = 0;

    for (let i = 0; i < parsedEntries.length; i++) {
      const e = parsedEntries[i];
      if (shouldInclude && !shouldInclude(e.path)) {
        skippedCount++;
        continue;
      }
      if (onProgress && (i & 15) === 0) {
        onProgress({ phase: "unzipping", current: i + 1, total: parsedEntries.length });
      }

      // Declared size & zip-bomb pre-checks
      if (e.uncompressedSize > limits.ZIP_MAX_ENTRY_BYTES) {
        throw makeError("ZIP_ENTRY_TOO_LARGE", "A file inside this zip exceeds the single-file size limit.");
      }
      if (totalDecompressed + e.uncompressedSize > limits.ZIP_MAX_TOTAL_BYTES) {
        throw makeError("ZIP_TOTAL_TOO_LARGE", "This zip archive exceeds the total uncompressed size limit.");
      }
      if (e.uncompressedSize >= limits.ZIP_RATIO_MIN_UNCOMPRESSED) {
        if (e.compressedSize === 0 || (e.uncompressedSize / e.compressedSize) > limits.ZIP_MAX_RATIO) {
          throw makeError("ZIP_BOMB", "This zip file has an unsafe compression ratio and was stopped for safety.");
        }
      }

      // Validate local header and slice compressed data
      const lh = e.localHeaderOffset;
      if (lh + 30 > bytes.byteLength || view.getUint32(lh, true) !== 0x04034b50) {
        throw makeError("ZIP_CORRUPT", "Local file header is missing or corrupt.");
      }
      const localFlags = view.getUint16(lh + 6, true);
      if ((localFlags & 0x0001) !== 0 || (localFlags & 0x0040) !== 0) {
        throw makeError("ZIP_ENCRYPTED", "Encrypted zip files are not supported.");
      }
      const localNameLen = view.getUint16(lh + 26, true);
      const localExtraLen = view.getUint16(lh + 28, true);
      const dataStart = lh + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + e.compressedSize;
      if (dataEnd > bytes.byteLength || dataStart > cdOffset) {
        throw makeError("ZIP_CORRUPT", "Compressed file data extends outside the zip archive.");
      }

      const slice = bytes.subarray(dataStart, dataEnd);
      let rawBytes;
      if (e.method === 0) {
        if (e.compressedSize !== e.uncompressedSize) {
          throw makeError("ZIP_SIZE_MISMATCH", "Stored zip entry has mismatched compressed and uncompressed sizes.");
        }
        rawBytes = slice;
      } else if (e.method === 8) {
        rawBytes = await inflateRawLimited(slice, {
          declaredSize: e.uncompressedSize,
          compressedSize: e.compressedSize,
          maxEntryBytes: limits.ZIP_MAX_ENTRY_BYTES,
          maxTotalBytes: limits.ZIP_MAX_TOTAL_BYTES,
          totalSoFar: totalDecompressed,
          maxRatio: limits.ZIP_MAX_RATIO,
          ratioMinBytes: limits.ZIP_RATIO_MIN_UNCOMPRESSED,
        });
      } else {
        throw makeError("ZIP_UNSUPPORTED_METHOD", "This zip uses an unsupported compression method (" + e.method + ").");
      }

      totalDecompressed += rawBytes.byteLength;
      const text = decoder.decode(rawBytes);
      files.push({
        path: e.path,
        text,
        bytes: rawBytes.byteLength,
      });
    }

    return {
      files,
      entryCount: parsedEntries.length,
      skippedCount,
      totalBytes: totalDecompressed,
    };
  }

  // =========================================================================
  // Built-in sample project (showcases cycles, unused file, hubs, TS alias, dynamic import)
  // =========================================================================
  function createSampleProject() {
    const raw = [
      {
        path: "sample-saas-app/tsconfig.json",
        text: [
          "{",
          "  // Sample TypeScript config with path alias",
          '  "compilerOptions": {',
          '    "baseUrl": ".",',
          '    "paths": {',
          '      "@/*": ["src/*"]',
          "    },",
          "  },",
          "}",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/index.ts",
        text: [
          'import { DashboardPage } from "@/pages/dashboard";',
          'import { BillingPage } from "@/pages/billing";',
          'import { logInfo } from "@/utils/logger";',
          "logInfo('App booted', DashboardPage, BillingPage);",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/pages/dashboard.tsx",
        text: [
          'import React from "react";',
          'import { getCurrentUser } from "@/services/auth";',
          'import { Modal } from "@/components/Modal";',
          'import { formatMoney } from "@/utils/format";',
          'import type { User } from "@/types/models";',
          "export function DashboardPage(u: User) { return [React, getCurrentUser, Modal, formatMoney, u]; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/pages/billing.tsx",
        text: [
          'import React from "react";',
          'import { createCheckout } from "@/services/billing";',
          'import { formatMoney } from "@/utils/format";',
          'import { logInfo } from "@/utils/logger";',
          "export function BillingPage() { return [React, createCheckout, formatMoney, logInfo]; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/services/billing.ts",
        text: [
          'import Stripe from "stripe";',
          'import { getActivePlan } from "./subscription";',
          'import { logInfo } from "@/utils/logger";',
          'import type { Plan } from "@/types/models";',
          "export function createCheckout(plan: Plan) { logInfo(Stripe, getActivePlan, plan); }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/services/subscription.ts",
        text: [
          'import { getCurrentUser } from "./auth";',
          'import { logInfo } from "@/utils/logger";',
          'import type { Plan } from "@/types/models";',
          "export function getActivePlan(): Plan { logInfo(getCurrentUser); return { id: 'pro' }; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/services/auth.ts",
        text: [
          'import { z } from "zod";',
          'import { createCheckout } from "./billing";',
          'import { logInfo } from "@/utils/logger";',
          'import type { User } from "@/types/models";',
          "export function getCurrentUser(): User { logInfo(z, createCheckout); return { id: 'u1' }; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/services/billing.test.ts",
        text: [
          'import { createCheckout } from "./billing";',
          "export const testCheckout = () => createCheckout({ id: 'pro' });",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/components/Modal.tsx",
        text: [
          'import React from "react";',
          'import { Portal } from "./Portal";',
          'import { logInfo } from "@/utils/logger";',
          "export function Modal() { return [React, Portal, logInfo]; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/components/Portal.tsx",
        text: [
          'import React from "react";',
          'import { Modal } from "./Modal";',
          "export function Portal() { return [React, Modal]; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/utils/logger.ts",
        text: [
          "export function logInfo(...args: unknown[]) { return args; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/utils/format.ts",
        text: [
          'import { logInfo } from "./logger";',
          "export function formatMoney(n: number) { logInfo(n); return '$' + n; }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/utils/pluginLoader.ts",
        text: [
          'import { logInfo } from "./logger";',
          "export async function loadPlugin(name: string) { logInfo(name); return import(`./plugins/${name}.js`); }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/utils/legacyFormatter.ts",
        text: [
          'import { formatMoney } from "./format";',
          "export function oldCurrencyLabel(n: number) { return formatMoney(n); }",
        ].join("\n"),
      },
      {
        path: "sample-saas-app/src/types/models.ts",
        text: [
          "export interface User { id: string; }",
          "export interface Plan { id: string; }",
        ].join("\n"),
      },
    ];
    return raw.map((f) => ({ path: f.path, text: f.text, bytes: f.text.length }));
  }

  const api = {
    LIMITS,
    SUPPORTED_EXTENSIONS,
    FOLDER_PALETTE,
    makeError,
    sanitizeDisplayText,
    escapeXml,
    sanitizeMermaidId,
    escapeMermaidLabel,
    isSupportedSourcePath,
    isConfigFilePath,
    shouldIgnorePath,
    isBinaryOrMinifiedContent,
    parseJsonc,
    scanImports,
    buildResolverContext,
    resolveImport,
    findCyclesIterative,
    classifyFileRole,
    analyzeProject,
    buildFolderGraph,
    computeLayout,
    buildMermaidExport,
    buildSvgExport,
    buildJsonExport,
    buildReportData,
    validateReportPayload,
    buildTextSummary,
    readZip,
    createSampleProject,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ImportGraphCore = api;
})(typeof self !== "undefined" ? self : (typeof window !== "undefined" ? window : globalThis));
