#!/usr/bin/env node
// Comprehensive Node assert test suite for Import Graph Visualizer (assets/js/import-graph-core.js).
"use strict";

const assert = require("assert");
const zlib = require("zlib");
const Core = require("../assets/js/import-graph-core.js");

// =========================================================================
// Helper: build real ZIP buffers using Node's zlib.deflateRawSync
// =========================================================================
function buildTestZip(entries, opts) {
  const o = opts || {};
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const nameBuf = Buffer.from(e.name, "utf8");
    const rawBuf = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data || ""), "utf8");
    const method = e.method !== undefined ? e.method : 8;
    const compBuf = e.rawCompressed
      ? e.rawCompressed
      : (method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf);
    const flags = e.flags || 0;
    const extraBuf = e.extra ? Buffer.from(e.extra) : Buffer.alloc(0);
    const declaredComp = e.declaredCompressedSize !== undefined ? e.declaredCompressedSize : compBuf.length;
    const declaredUncomp = e.declaredUncompressedSize !== undefined ? e.declaredUncompressedSize : rawBuf.length;
    const diskStart = e.diskStart || 0;
    const localFlags = e.localFlags !== undefined ? e.localFlags : flags;

    // Local File Header (30 bytes)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(localFlags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(declaredComp >>> 0, 18);
    lh.writeUInt32LE(declaredUncomp >>> 0, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    const localChunk = Buffer.concat([lh, nameBuf, compBuf]);
    localParts.push(localChunk);

    // Central Directory Header (46 bytes)
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(declaredComp >>> 0, 20);
    cd.writeUInt32LE(declaredUncomp >>> 0, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(extraBuf.length, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(diskStart, 34);
    cd.writeUInt32LE(e.localHeaderOffset !== undefined ? e.localHeaderOffset : offset, 42);

    cdParts.push(Buffer.concat([cd, nameBuf, extraBuf]));
    offset += localChunk.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const parts = [...localParts, cdBuf];

  if (o.zip64Locator) {
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    parts.push(loc);
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(o.diskNumber || 0, 4);
  eocd.writeUInt16LE(o.cdStartDisk || 0, 6);
  eocd.writeUInt16LE(o.entriesOnDisk !== undefined ? o.entriesOnDisk : entries.length, 8);
  eocd.writeUInt16LE(o.totalEntries !== undefined ? o.totalEntries : entries.length, 10);
  eocd.writeUInt32LE(o.cdSize !== undefined ? o.cdSize : cdBuf.length, 12);
  eocd.writeUInt32LE(o.cdOffset !== undefined ? o.cdOffset : offset, 16);
  eocd.writeUInt16LE(0, 20);
  parts.push(eocd);

  return new Uint8Array(Buffer.concat(parts));
}

async function assertRejectsCode(promise, expectedCode, label) {
  let caught = null;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `${label}: expected rejection with code ${expectedCode}, but resolved`);
  assert.strictEqual(caught.code, expectedCode, `${label}: expected code ${expectedCode}, got ${caught.code} (${caught.message})`);
}

function assertThrowsCode(fn, expectedCode, label) {
  let caught = null;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `${label}: expected throw with code ${expectedCode}, but succeeded`);
  assert.strictEqual(caught.code, expectedCode, `${label}: expected code ${expectedCode}, got ${caught.code} (${caught.message})`);
}

// =========================================================================
// 1. SCANNER TESTS
// =========================================================================
function testScanner() {
  // Comments, strings, template literals, regex literals containing "import" and "require"
  const tricky = [
    "// import fake1 from './fake1'",
    "/* multi-line comment",
    "   import fake2 from './fake2'",
    "   require('./fake3')",
    "*/",
    'const s1 = "import fake4 from \'./fake4\'";',
    "const s2 = 'require(\"./fake5\")';",
    "const t1 = `import fake6 from './fake6'`;",
    "const t2 = `nested ${`inner import fake7 from './fake7'`} and ${require('./real-in-template')}`;",
    "const re1 = /import fake8 from '\\/fake8'/g;",
    "const re2 = /[\\/]import fake9 from 'x'/i;",
    "const div = a / b / c;",
    'import "./side-effect";',
    'import def, {\n  alpha,\n  beta as b\n} from "./multiline";',
    'import type { User, Plan } from "./types-a";',
    'import type Account from "./types-b";',
    'import { type OnlyA, type OnlyB } from "./types-c";',
    'import { ValA, type MixB } from "./mixed";',
    'export * from "./re-all";',
    'export * as ns from "./re-ns";',
    'export {\n  foo,\n  bar as baz\n} from "./re-named";',
    'export type { OnlyExportType } from "./re-type";',
    'export { localOnly };',
    'const lazy = () => import("./dynamic-literal");',
    'const dynVar = (name) => import(name);',
    'const dynTpl = (p) => import(`./plugins/${p}.js`);',
    'const cjs = require("./cjs-real");',
    'const obj = { require(x) { return x; } };',
    'obj.require("./not-a-require");',
    'const meta = import.meta.url;',
    'import { naïve, 日本語 as jp } from "./unicode";',
  ].join("\n");

  const found = Core.scanImports(tricky, ".ts");
  const specs = found.filter((x) => x.specifier !== null).map((x) => x.specifier);
  const expectedSpecs = [
    "./real-in-template",
    "./side-effect",
    "./multiline",
    "./types-a",
    "./types-b",
    "./types-c",
    "./mixed",
    "./re-all",
    "./re-ns",
    "./re-named",
    "./re-type",
    "./dynamic-literal",
    "./cjs-real",
    "./unicode",
  ];
  assert.deepStrictEqual(specs, expectedSpecs, "scanner extracted exact real imports without false positives");

  // Type-only flags
  const bySpec = Object.fromEntries(found.filter((x) => x.specifier).map((x) => [x.specifier, x]));
  assert.strictEqual(bySpec["./types-a"].isTypeOnly, true);
  assert.strictEqual(bySpec["./types-b"].isTypeOnly, true);
  assert.strictEqual(bySpec["./types-c"].isTypeOnly, true);
  assert.strictEqual(bySpec["./mixed"].isTypeOnly, false);
  assert.strictEqual(bySpec["./re-type"].isTypeOnly, true);
  assert.strictEqual(bySpec["./re-named"].isTypeOnly, false);
  assert.strictEqual(bySpec["./dynamic-literal"].kind, "dynamic");
  assert.strictEqual(bySpec["./cjs-real"].kind, "require");

  // Dynamic unresolved count
  const dynamicUnresolved = found.filter((x) => x.kind === "dynamic-unresolved");
  assert.strictEqual(dynamicUnresolved.length, 2, "two dynamic unresolved imports counted");

  // CRLF and UTF-8 BOM
  const bomCrlf = "\uFEFFimport a from './a';\r\nimport b from './b';\r\n";
  const bomFound = Core.scanImports(bomCrlf, ".js");
  assert.deepStrictEqual(bomFound.map((x) => x.specifier), ["./a", "./b"]);
  assert.strictEqual(bomFound[1].line, 2);

  // Unterminated string, comment and template literal must not hang or throw
  assert.doesNotThrow(() => Core.scanImports('const x = "unterminated\nimport a from "./ok";', ".js"));
  assert.deepStrictEqual(
    Core.scanImports('const x = "unterminated\nimport a from "./ok";', ".js").map((x) => x.specifier),
    ["./ok"]
  );
  assert.deepStrictEqual(Core.scanImports('import a from "./before"; /* unterminated comment', ".js").map((x) => x.specifier), ["./before"]);
  assert.deepStrictEqual(Core.scanImports('import a from "./before"; const t = `unterminated ${1 + 2}', ".js").map((x) => x.specifier), ["./before"]);

  // Vue, Svelte, Astro script block extraction
  const vueSrc = '<template><p>import fake from "./no"</p></template><script setup lang="ts">import Card from "./Card.vue";</script>';
  assert.deepStrictEqual(Core.scanImports(vueSrc, ".vue").map((x) => x.specifier), ["./Card.vue"]);

  const svelteSrc = '<script>import store from "./store";</script><div>import fake from "./no"</div>';
  assert.deepStrictEqual(Core.scanImports(svelteSrc, ".svelte").map((x) => x.specifier), ["./store"]);

  const astroSrc = '---\nimport Layout from "../layouts/Base.astro";\n---\n<h1>import fake from "./no"</h1><script>import "./client.js";</script>';
  assert.deepStrictEqual(Core.scanImports(astroSrc, ".astro").map((x) => x.specifier), ["../layouts/Base.astro", "./client.js"]);

  // 1 MB single-line minified file within time budget
  const filler = "var a=1/2+3;function f(x){return x+1;}";
  const repeatCount = Math.ceil((1024 * 1024) / filler.length);
  const oneMbMinified = 'import x from "./start";' + filler.repeat(repeatCount) + 'import y from "./end";';
  const t0 = Date.now();
  const minFound = Core.scanImports(oneMbMinified, ".js");
  const elapsed = Date.now() - t0;
  assert.deepStrictEqual(minFound.map((x) => x.specifier), ["./start", "./end"]);
  assert.ok(elapsed < 2000, `1 MB minified scan took ${elapsed}ms, expected < 2000ms`);

  // Binary garbage without hanging
  let binary = "";
  for (let i = 0; i < 4096; i++) binary += String.fromCharCode((i * 37) & 0xFF);
  assert.doesNotThrow(() => Core.scanImports(binary, ".js"));
}

// =========================================================================
// 2. RESOLVER TESTS
// =========================================================================
function testResolver() {
  const files = [
    "src/index.ts",
    "src/utils/math.ts",
    "src/components/Button/index.tsx",
    "src/esm/helper.ts",
    "src/alias/theme.ts",
    "src/base/config.ts",
    "src/dup/Utils.ts",
    "src/dup/utils.ts",
    "src/deep/child.ts",
  ];

  const configMap = new Map([
    ["tsconfig.base.json", [
      "{",
      "  /* base config with trailing comma */",
      '  "compilerOptions": {',
      '    "baseUrl": "src",',
      '    "paths": {',
      '      "@base/*": ["base/*"],',
      "    },",
      "  },",
      "}",
    ].join("\n")],
    ["tsconfig.json", [
      "{",
      "  // JSONC line comment",
      '  "extends": "./tsconfig.base.json",',
      '  "compilerOptions": {',
      '    "paths": {',
      '      "@/*": ["*"],',
      '      "@alias/*": ["alias/*"],',
      "    },",
      "  },",
      "}",
    ].join("\n")],
  ]);

  const ctx = Core.buildResolverContext(files, configMap);

  // Extension probing
  assert.strictEqual(Core.resolveImport("src/index.ts", "./utils/math", ctx).target, "src/utils/math.ts");
  // Index file probing
  assert.strictEqual(Core.resolveImport("src/index.ts", "./components/Button", ctx).target, "src/components/Button/index.tsx");
  // TypeScript ESM .js -> .ts
  assert.strictEqual(Core.resolveImport("src/index.ts", "./esm/helper.js", ctx).target, "src/esm/helper.ts");
  // tsconfig paths alias + JSONC + extends
  assert.strictEqual(Core.resolveImport("src/index.ts", "@alias/theme", ctx).target, "src/alias/theme.ts");
  assert.strictEqual(Core.resolveImport("src/index.ts", "@/utils/math", ctx).target, "src/utils/math.ts");
  // tsconfig baseUrl (inherited from extends)
  assert.strictEqual(Core.resolveImport("src/index.ts", "base/config", ctx).target, "src/base/config.ts");
  // Escaping project root
  const escaped = Core.resolveImport("src/deep/child.ts", "../../../outside", ctx);
  assert.strictEqual(escaped.kind, "unresolved");
  assert.strictEqual(escaped.reason, "escapes_root");
  // Case collisions flagged, not crashed
  assert.strictEqual(ctx.caseCollisions.length, 1);
  assert.deepStrictEqual(ctx.caseCollisions[0].files, ["src/dup/Utils.ts", "src/dup/utils.ts"]);
  // External packages & scoped packages
  const ext1 = Core.resolveImport("src/index.ts", "lodash/merge", ctx);
  assert.strictEqual(ext1.kind, "external");
  assert.strictEqual(ext1.packageName, "lodash");
  const ext2 = Core.resolveImport("src/index.ts", "@tanstack/react-query/devtools", ctx);
  assert.strictEqual(ext2.kind, "external");
  assert.strictEqual(ext2.packageName, "@tanstack/react-query");
  const ext3 = Core.resolveImport("src/index.ts", "node:fs", ctx);
  assert.strictEqual(ext3.kind, "external");
  assert.strictEqual(ext3.packageName, "node:fs");
  // Empty specifier
  const empty = Core.resolveImport("src/index.ts", "   ", ctx);
  assert.strictEqual(empty.kind, "unresolved");
  assert.strictEqual(empty.reason, "empty");
}

// =========================================================================
// 3. GRAPH & ITERATIVE TARJAN TESTS
// =========================================================================
function testGraph() {
  // Self import
  const selfRes = Core.analyzeProject([
    { path: "a.js", text: 'import "./a";', bytes: 13 },
  ], { keepRootFolder: true });
  assert.strictEqual(selfRes.summary.circularDependencies, 1);
  assert.deepStrictEqual(selfRes.cycles[0], ["a.js", "a.js"]);

  // 2-cycle
  const twoRes = Core.analyzeProject([
    { path: "a.js", text: 'import "./b";', bytes: 13 },
    { path: "b.js", text: 'import "./a";', bytes: 13 },
  ], { keepRootFolder: true });
  assert.strictEqual(twoRes.summary.circularDependencies, 1);
  assert.deepStrictEqual(twoRes.cycles[0], ["a.js", "b.js", "a.js"]);

  // 3-cycle + separate 2-cycle + disconnected node
  const multiRes = Core.analyzeProject([
    { path: "a.js", text: 'import "./b";', bytes: 13 },
    { path: "b.js", text: 'import "./c";', bytes: 13 },
    { path: "c.js", text: 'import "./a";', bytes: 13 },
    { path: "x.js", text: 'import "./y";', bytes: 13 },
    { path: "y.js", text: 'import "./x";', bytes: 13 },
    { path: "orphan.js", text: "export const z = 1;", bytes: 19 },
  ], { keepRootFolder: true });
  assert.strictEqual(multiRes.summary.circularDependencies, 2);
  assert.strictEqual(multiRes.summary.unusedFiles, 1);
  assert.strictEqual(multiRes.unusedFiles[0].id, "orphan.js");
  assert.strictEqual(multiRes.unusedFiles[0].isLikelyEntryPoint, false);

  // Nested SCC: a <-> b and b <-> c (one SCC containing two overlapping cycles)
  const nestedRes = Core.analyzeProject([
    { path: "a.js", text: 'import "./b";', bytes: 13 },
    { path: "b.js", text: 'import "./a"; import "./c";', bytes: 27 },
    { path: "c.js", text: 'import "./b";', bytes: 13 },
  ], { keepRootFolder: true });
  assert.ok(nestedRes.cycles.length >= 2, "nested SCC reports both overlapping cycles");
  assert.strictEqual(nestedRes.summary.filesInCycles, 3);

  // 10,000-node chain: zero stack overflow, 0 cycles, fast
  const chainN = 10000;
  const chainIds = [];
  const chainAdj = [];
  for (let i = 0; i < chainN; i++) {
    chainIds.push("f" + String(i).padStart(5, "0") + ".js");
    chainAdj.push(i + 1 < chainN ? [i + 1] : []);
  }
  const tChain = Date.now();
  const chainCycles = Core.findCyclesIterative(chainIds, chainAdj, 50);
  const chainMs = Date.now() - tChain;
  assert.strictEqual(chainCycles.cycles.length, 0);
  assert.strictEqual(chainCycles.totalCyclesFound, 0);
  assert.ok(chainMs < 3000, `10,000-node chain took ${chainMs}ms, expected < 3000ms`);

  // 10,000-node cycle: zero stack overflow, 1 cycle of 10,001 elements, fast
  const cycAdj = chainAdj.map((arr) => arr.slice());
  cycAdj[chainN - 1] = [0];
  const tCyc = Date.now();
  const bigCycle = Core.findCyclesIterative(chainIds, cycAdj, 50);
  const cycMs = Date.now() - tCyc;
  assert.strictEqual(bigCycle.cycles.length, 1);
  assert.strictEqual(bigCycle.cycles[0].length, chainN + 1);
  assert.strictEqual(bigCycle.cycles[0][0], "f00000.js");
  assert.strictEqual(bigCycle.cycles[0][chainN], "f00000.js");
  assert.ok(cycMs < 3000, `10,000-node cycle took ${cycMs}ms, expected < 3000ms`);

  // Unused detection & entry-point labelling
  const roleRes = Core.analyzeProject([
    { path: "src/index.ts", text: 'import "./shared";', bytes: 18 },
    { path: "src/pages/home.tsx", text: 'import "../shared";', bytes: 19 },
    { path: "src/shared.test.ts", text: 'import "./shared";', bytes: 18 },
    { path: "vite.config.ts", text: "export default {};", bytes: 18 },
    { path: "src/unusedHelper.ts", text: "export const n = 1;", bytes: 19 },
    { path: "src/shared.ts", text: "export const s = 2;", bytes: 19 },
  ], { keepRootFolder: true });
  const unusedById = Object.fromEntries(roleRes.unusedFiles.map((u) => [u.id, u]));
  assert.strictEqual(unusedById["src/index.ts"].isLikelyEntryPoint, true);
  assert.strictEqual(unusedById["src/pages/home.tsx"].isLikelyEntryPoint, true);
  assert.strictEqual(unusedById["src/shared.test.ts"].isLikelyEntryPoint, true);
  assert.strictEqual(unusedById["vite.config.ts"].isLikelyEntryPoint, true);
  assert.strictEqual(unusedById["src/unusedHelper.ts"].isLikelyEntryPoint, false);
  assert.strictEqual(unusedById["src/shared.ts"], undefined);

  // Hub ranking ties must be stable regardless of input file order
  const tieFilesA = [
    { path: "src/entry.js", text: 'import "./b"; import "./a"; import "./c";', bytes: 41 },
    { path: "src/c.js", text: "export const c = 1;", bytes: 19 },
    { path: "src/a.js", text: "export const a = 1;", bytes: 19 },
    { path: "src/b.js", text: "export const b = 1;", bytes: 19 },
  ];
  const tieFilesB = tieFilesA.slice().reverse();
  const hubsA = Core.analyzeProject(tieFilesA, { keepRootFolder: true }).hubsByIn.map((h) => h.id);
  const hubsB = Core.analyzeProject(tieFilesB, { keepRootFolder: true }).hubsByIn.map((h) => h.id);
  assert.deepStrictEqual(hubsA, ["src/a.js", "src/b.js", "src/c.js"]);
  assert.deepStrictEqual(hubsB, hubsA, "hub ranking ties are stable");
}

// =========================================================================
// 4. ZIP READER TESTS (real zlib zips)
// =========================================================================
async function testZipReader() {
  // Valid zip (both deflate and stored + folder entry)
  const validZip = buildTestZip([
    { name: "demo/", data: "", method: 0 },
    { name: "demo/src/a.js", data: 'import "./b";', method: 8 },
    { name: "demo/src/b.js", data: "export const b = 42;", method: 0 },
  ]);
  const res = await Core.readZip(validZip);
  assert.strictEqual(res.files.length, 2);
  assert.strictEqual(res.files[0].path, "demo/src/a.js");
  assert.strictEqual(res.files[0].text, 'import "./b";');
  assert.strictEqual(res.files[1].text, "export const b = 42;");

  // Empty zip
  const emptyZip = buildTestZip([]);
  const emptyRes = await Core.readZip(emptyZip);
  assert.strictEqual(emptyRes.files.length, 0);
  assert.strictEqual(emptyRes.entryCount, 0);

  // Zip-slip ../x
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "../escape.js", data: "x" }])),
    "ZIP_BAD_PATH",
    "zip-slip ../"
  );

  // Absolute path
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "/etc/passwd.js", data: "x" }])),
    "ZIP_BAD_PATH",
    "absolute path"
  );

  // Backslash path
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src\\evil.js", data: "x" }])),
    "ZIP_BAD_PATH",
    "backslash path"
  );

  // Drive-letter path
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "C:/Windows/evil.js", data: "x" }])),
    "ZIP_BAD_PATH",
    "drive-letter path"
  );

  // NUL byte in filename
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/a\u0000.js", data: "x" }])),
    "ZIP_BAD_PATH",
    "NUL in name"
  );

  // Duplicate names after normalization
  await assertRejectsCode(
    Core.readZip(buildTestZip([
      { name: "./src/a.js", data: "const a = 1;" },
      { name: "src/a.js", data: "const a = 2;" },
    ])),
    "ZIP_DUPLICATE_PATH",
    "duplicate normalized names"
  );

  // Encrypted flag
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/secret.js", data: "x", flags: 0x0001 }])),
    "ZIP_ENCRYPTED",
    "encrypted flag"
  );

  // ZIP64 marker (locator)
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/a.js", data: "x" }], { zip64Locator: true })),
    "ZIP_64",
    "zip64 locator"
  );

  // ZIP64 extra field (0x0001)
  const zip64Extra = Buffer.alloc(4);
  zip64Extra.writeUInt16LE(0x0001, 0);
  zip64Extra.writeUInt16LE(0, 2);
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/a.js", data: "x", extra: zip64Extra }])),
    "ZIP_64",
    "zip64 extra field"
  );

  // Multi-disk zip
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/a.js", data: "x" }], { diskNumber: 1 })),
    "ZIP_MULTI_DISK",
    "multi-disk zip"
  );

  // Truncated file
  await assertRejectsCode(
    Core.readZip(validZip.subarray(0, Math.floor(validZip.length / 2))),
    "ZIP_CORRUPT",
    "truncated zip"
  );

  // Wrong declared size (header lies: claims 5 bytes, actually 20 bytes)
  await assertRejectsCode(
    Core.readZip(buildTestZip([{
      name: "src/lie.js",
      data: "export const x = 12345;",
      method: 8,
      declaredUncompressedSize: 5,
    }])),
    "ZIP_SIZE_MISMATCH",
    "wrong declared size (too small)"
  );

  // Wrong declared size (header claims 100 bytes, actually 10 bytes)
  await assertRejectsCode(
    Core.readZip(buildTestZip([{
      name: "src/lie2.js",
      data: "const a=1;",
      method: 8,
      declaredUncompressedSize: 100,
    }])),
    "ZIP_SIZE_MISMATCH",
    "wrong declared size (too large)"
  );

  // Compression bomb (high ratio: 512 KB of zeros compresses to ~500 bytes, ratio ~1000 > 100)
  const zeros = Buffer.alloc(512 * 1024, 0);
  await assertRejectsCode(
    Core.readZip(buildTestZip([{ name: "src/bomb.js", data: zeros, method: 8 }])),
    "ZIP_BOMB",
    "compression bomb"
  );

  // Too many entries
  const manyEntries = Array.from({ length: 12 }, (_, idx) => ({ name: `f${idx}.js`, data: "1", method: 0 }));
  await assertRejectsCode(
    Core.readZip(buildTestZip(manyEntries), { limits: { ZIP_MAX_ENTRIES: 10 } }),
    "ZIP_TOO_MANY_ENTRIES",
    "too many entries"
  );
}

// =========================================================================
// 5. EXPORTS & HOSTILE FILENAME ESCAPING TESTS
// =========================================================================
function testExportsAndEscaping() {
  const longName = "src/" + "a".repeat(5000) + ".js";
  const hostileName = 'src/<script>alert("x")</script>\n`backtick`]_\u202Ertl.js';
  const analysis = Core.analyzeProject([
    { path: hostileName, text: 'import "./ok";', bytes: 14 },
    { path: "src/ok.js", text: "export const ok = 1;", bytes: 20 },
    { path: longName, text: 'import "./ok";', bytes: 14 },
  ], { keepRootFolder: true });

  const layout = Core.computeLayout(analysis.nodes, analysis.edges, { width: 800, height: 500 });

  // SVG export
  const svg = Core.buildSvgExport(analysis.nodes, analysis.edges, layout);
  assert.ok(!svg.includes("<script>"), "SVG must never contain raw <script>");
  assert.ok(!svg.includes("\u202E"), "SVG must strip RTL override character");
  assert.ok(!svg.includes("a".repeat(200)), "SVG must cap 5,000-char filenames");

  // Mermaid export
  const mmd = Core.buildMermaidExport(analysis);
  assert.ok(mmd.startsWith("graph LR\n"));
  assert.ok(!mmd.includes("<script>"), "Mermaid must escape <script>");
  assert.ok(!mmd.includes("\u202E"), "Mermaid must strip RTL override");
  assert.ok(!mmd.includes("`"), "Mermaid must escape backticks");
  assert.ok(!mmd.includes("a".repeat(200)), "Mermaid must cap 5,000-char filenames");

  // Verify every Mermaid node ID contains strictly safe identifier characters
  const nodeDeclLines = mmd.split("\n").filter((l) => /^\s+\S+\[/.test(l));
  assert.strictEqual(nodeDeclLines.length, 3);
  for (const line of nodeDeclLines) {
    const idMatch = line.match(/^\s+([^\[\s]+)\["([^"]*)"\]$/);
    assert.ok(idMatch, `Mermaid node declaration syntax is valid: ${line}`);
    assert.ok(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(idMatch[1]), `Mermaid ID is strictly safe: ${idMatch[1]}`);
    assert.ok(!idMatch[2].includes("]"), "Mermaid label contains no raw closing bracket");
    assert.ok(!idMatch[2].includes("\n"), "Mermaid label contains no raw newline");
  }

  // JSON export parses back cleanly
  const jsonText = Core.buildJsonExport(analysis);
  assert.ok(!jsonText.includes("\u202E"), "JSON export strips RTL override");
  const parsed = JSON.parse(jsonText);
  assert.strictEqual(parsed.summary.filesScanned, 3);
  assert.ok(parsed.nodes.every((n) => n.id.length <= Core.LIMITS.MAX_DISPLAY_NAME_LEN));
}

// =========================================================================
// 6. LIMITS ENFORCEMENT TESTS
// =========================================================================
async function testLimits() {
  // Verify LIMITS constants exist and have expected bounds
  assert.strictEqual(Core.LIMITS.MAX_FILES, 5000);
  assert.strictEqual(Core.LIMITS.MAX_FILE_BYTES, 1572864);
  assert.strictEqual(Core.LIMITS.MAX_TOTAL_BYTES, 62914560);
  assert.strictEqual(Core.LIMITS.TIME_BUDGET_MS, 20000);
  assert.strictEqual(Core.LIMITS.MAX_EDGES_SHOWN, 12000);
  assert.ok(Core.LIMITS.MAX_NODES_RENDER > 0);
  assert.ok(Core.LIMITS.MAX_CYCLES_REPORTED > 0);

  // MAX_FILES
  const sixFiles = Array.from({ length: 6 }, (_, i) => ({ path: `f${i}.js`, text: "export const x = 1;", bytes: 19 }));
  assertThrowsCode(
    () => Core.analyzeProject(sixFiles, { keepRootFolder: true, limits: { MAX_FILES: 5 } }),
    "LIMIT_FILES",
    "MAX_FILES enforced"
  );

  // MAX_FILE_BYTES
  assertThrowsCode(
    () => Core.analyzeProject([{ path: "big.js", text: "export const x = 1;", bytes: 200 }], { keepRootFolder: true, limits: { MAX_FILE_BYTES: 100 } }),
    "LIMIT_FILE_SIZE",
    "MAX_FILE_BYTES enforced"
  );

  // MAX_TOTAL_BYTES
  assertThrowsCode(
    () => Core.analyzeProject([
      { path: "a.js", text: "export const a = 1;", bytes: 80 },
      { path: "b.js", text: "export const b = 1;", bytes: 80 },
    ], { keepRootFolder: true, limits: { MAX_TOTAL_BYTES: 100 } }),
    "LIMIT_TOTAL_SIZE",
    "MAX_TOTAL_BYTES enforced"
  );

  // TIME_BUDGET_MS
  assertThrowsCode(
    () => Core.analyzeProject([{ path: "a.js", text: "export const a = 1;", bytes: 19 }], { keepRootFolder: true, limits: { TIME_BUDGET_MS: 0 } }),
    "LIMIT_TIME",
    "TIME_BUDGET_MS enforced"
  );

  // MAX_NODES_RENDER -> autoFolderMode
  const autoRes = Core.analyzeProject(sixFiles, { keepRootFolder: true, limits: { MAX_NODES_RENDER: 4 } });
  assert.strictEqual(autoRes.autoFolderMode, true);

  // MAX_EDGES_SHOWN -> edgesTruncated
  const hubFiles = [
    { path: "hub.js", text: 'import "./a"; import "./b"; import "./c"; import "./d";', bytes: 55 },
    { path: "a.js", text: "export const a = 1;", bytes: 19 },
    { path: "b.js", text: "export const b = 1;", bytes: 19 },
    { path: "c.js", text: "export const c = 1;", bytes: 19 },
    { path: "d.js", text: "export const d = 1;", bytes: 19 },
  ];
  const edgeCapRes = Core.analyzeProject(hubFiles, { keepRootFolder: true, limits: { MAX_EDGES_SHOWN: 2 } });
  assert.strictEqual(edgeCapRes.edges.length, 2);
  assert.strictEqual(edgeCapRes.edgesTruncated, 2);

  // MAX_CYCLES_REPORTED -> cyclesOverflow
  const manySelfCycles = Array.from({ length: 5 }, (_, i) => ({
    path: `c${i}.js`,
    text: `import "./c${i}";`,
    bytes: 16,
  }));
  const cycCapRes = Core.analyzeProject(manySelfCycles, { keepRootFolder: true, limits: { MAX_CYCLES_REPORTED: 2 } });
  assert.strictEqual(cycCapRes.cycles.length, 2);
  assert.strictEqual(cycCapRes.cyclesOverflow, 3);

  // ZIP_MAX_ENTRY_BYTES & ZIP_MAX_TOTAL_BYTES
  const zipTwoFiles = buildTestZip([
    { name: "a.js", data: "x".repeat(200), method: 0 },
    { name: "b.js", data: "y".repeat(200), method: 0 },
  ]);
  await assertRejectsCode(
    Core.readZip(zipTwoFiles, { limits: { ZIP_MAX_ENTRY_BYTES: 100 } }),
    "ZIP_ENTRY_TOO_LARGE",
    "ZIP_MAX_ENTRY_BYTES enforced"
  );
  await assertRejectsCode(
    Core.readZip(zipTwoFiles, { limits: { ZIP_MAX_TOTAL_BYTES: 300 } }),
    "ZIP_TOTAL_TOO_LARGE",
    "ZIP_MAX_TOTAL_BYTES enforced"
  );
}

// =========================================================================
// 7. BUILT-IN SAMPLE PROJECT TEST
// =========================================================================
function testSampleProject() {
  const files = Core.createSampleProject();
  const analysis = Core.analyzeProject(files);
  assert.ok(analysis.summary.filesScanned >= 12, "sample project scans all source files");
  assert.strictEqual(analysis.summary.circularDependencies, 2, "sample project has 2 deliberate cycles");
  assert.ok(
    analysis.unusedFiles.some((u) => u.id === "src/utils/legacyFormatter.ts" && !u.isLikelyEntryPoint),
    "sample project detects non-entry unused file"
  );
  assert.strictEqual(analysis.hubsByIn[0].id, "src/utils/logger.ts", "sample project identifies top hub");
  assert.ok(analysis.summary.dynamicUnresolved >= 1, "sample project includes a dynamic unresolved import");
  assert.ok(analysis.externalPackages.some((p) => p.name === "react"), "sample project tracks external packages");

  const folderGraph = Core.buildFolderGraph(analysis, {});
  assert.ok(folderGraph.nodes.length >= 4, "folder summary builds folder nodes");
  const layout = Core.computeLayout(analysis.nodes, analysis.edges, { width: 1200, height: 760 });
  assert.strictEqual(Object.keys(layout.positions).length, analysis.nodes.length);
  assert.ok(layout.bounds && Number.isFinite(layout.bounds.minX) && layout.bounds.maxX >= layout.bounds.minX, "layout returns numeric bounds");
  for (const id of Object.keys(layout.positions)) {
    const pos = layout.positions[id];
    assert.ok(pos.r >= 7 && pos.r <= 28, `node radius ${pos.r} for ${id} is within 7..28`);
  }
}

// =========================================================================
// 8. REPORT SERIALIZER & POSTMESSAGE PAYLOAD VALIDATION TESTS
// =========================================================================
function testReportData() {
  const longName = "src/" + "b".repeat(5000) + ".ts";
  const hostileCycleName = "src/<img src=x onerror=1>\u202Ertl.ts";
  const hostileLineName = 'src/<script>"quoted"</script>\n\u202Eline.ts';
  const analysis = Core.analyzeProject([
    { path: hostileCycleName, text: 'import "./ok"; import "pkg-\u202Eevil";', bytes: 42 },
    { path: "src/ok.ts", text: 'import "./<img src=x onerror=1>\u202Ertl";', bytes: 44 },
    { path: hostileLineName, text: 'import "../ok";', bytes: 15 },
    { path: longName, text: 'import "./missing-\u202Epath";', bytes: 28 },
  ], { keepRootFolder: true });

  const report = Core.buildReportData(analysis, {
    projectName: '<img src=x onerror=alert(1)>\n\u202E' + "P".repeat(200),
    generatedAt: "2026-12-11T10:00:00.000Z",
  });

  // Structured-clone safe (no functions, no DOM, survives structuredClone & JSON round-trip)
  const cloned = structuredClone(report);
  assert.deepStrictEqual(cloned, report, "report payload survives structuredClone cleanly");

  // No functions anywhere in the payload tree
  function assertNoFunctions(val) {
    assert.notStrictEqual(typeof val, "function", "report payload must not contain functions");
    if (Array.isArray(val)) {
      for (const item of val) assertNoFunctions(item);
    } else if (val && typeof val === "object") {
      for (const k of Object.keys(val)) assertNoFunctions(val[k]);
    }
  }
  assertNoFunctions(report);

  // Hostile names sanitized and length-capped across project, nodes, cycles, unresolved & packages
  assert.strictEqual(report.schemaVersion, 1);
  assert.ok(!report.projectName.includes("\u202E"), "projectName strips RTL override");
  assert.ok(!report.projectName.includes("\n"), "projectName strips newlines");
  assert.ok(report.projectName.length <= 80, "projectName length capped");
  assert.strictEqual(report.cycles.length, 1, "cycle with hostile filename is included");
  assert.ok(report.cycles[0].every((p) => !p.includes("\u202E") && !p.includes("\n")), "cycle paths strip RTL override and newlines");
  assert.ok(report.nodes.every((n) => !n.id.includes("\u202E") && !n.id.includes("\n") && n.id.length <= Core.LIMITS.MAX_DISPLAY_NAME_LEN));
  assert.ok(report.unresolvedImports.every((u) => !u.specifier.includes("\u202E") && u.source.length <= Core.LIMITS.MAX_DISPLAY_NAME_LEN));
  assert.ok(report.externalPackages.every((p) => !p.name.includes("\u202E")));

  // Compatible with buildJsonExport and buildTextSummary on the report page
  const jsonText = Core.buildJsonExport(report);
  const parsedJson = JSON.parse(jsonText);
  assert.strictEqual(parsedJson.summary.filesScanned, 4);
  const summaryText = Core.buildTextSummary(report);
  assert.ok(summaryText.includes("Files scanned: 4"), "buildTextSummary works on report payload");

  // validateReportPayload accepts valid payload and rejects malformed inputs
  const validated = Core.validateReportPayload(cloned);
  assert.ok(validated !== null, "validateReportPayload accepts valid payload");
  assert.strictEqual(validated.summary.filesScanned, 4);

  assert.strictEqual(Core.validateReportPayload(null), null);
  assert.strictEqual(Core.validateReportPayload([]), null);
  assert.strictEqual(Core.validateReportPayload({}), null);
  assert.strictEqual(Core.validateReportPayload(Object.assign({}, cloned, { schemaVersion: 2 })), null);
  assert.strictEqual(Core.validateReportPayload(Object.assign({}, cloned, { cycles: "not-array" })), null);
  assert.strictEqual(Core.validateReportPayload(Object.assign({}, cloned, { summary: { filesScanned: -1 } })), null);
  assert.strictEqual(Core.validateReportPayload(Object.assign({}, cloned, { summary: Object.assign({}, cloned.summary, { filesScanned: NaN }) })), null);
}

async function main() {
  testScanner();
  testResolver();
  testGraph();
  await testZipReader();
  testExportsAndEscaping();
  await testLimits();
  testSampleProject();
  testReportData();
  console.log("Import Graph Visualizer tests passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
