#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

// Pages are validated as published: the Astro build in dist/ (run `npm run build`
// first). Source-only files such as blog/_template.html are read from the repo.
const SOURCE_ROOT = path.join(__dirname, "..");
const ROOT = path.join(SOURCE_ROOT, "dist");
if (!fs.existsSync(path.join(ROOT, "index.html"))) {
  console.error("dist/ is missing. Run `npm run build` before validating the site.");
  process.exit(1);
}
const SITE_URL = "https://aisaaswithmustafa.com";
const errors = [];
const pages = [
  { file: "index.html", canonical: `${SITE_URL}/`, primaryPhrase: "full-stack" },
  {
    file: "full-stack-development-services-dubai.html",
    canonical: `${SITE_URL}/full-stack-development-services-dubai.html`,
    primaryPhrase: "custom software",
  },
  {
    file: "full-stack-development-services-abu-dhabi.html",
    canonical: `${SITE_URL}/full-stack-development-services-abu-dhabi.html`,
    primaryPhrase: "full-stack developer in abu dhabi",
  },
  {
    file: "ai-saas-development-services.html",
    canonical: `${SITE_URL}/ai-saas-development-services.html`,
    primaryPhrase: "ai saas development services",
  },
  {
    file: "shopify-app-development-services.html",
    canonical: `${SITE_URL}/shopify-app-development-services.html`,
    primaryPhrase: "shopify app development",
  },
  {
    file: "shopify-dropshipping-store-setup.html",
    canonical: `${SITE_URL}/shopify-dropshipping-store-setup.html`,
    primaryPhrase: "shopify dropshipping store setup",
  },
  {
    file: "pricing.html",
    canonical: `${SITE_URL}/pricing.html`,
    primaryPhrase: "web development pricing",
  },
  {
    file: "cultureai-case-study.html",
    canonical: `${SITE_URL}/cultureai-case-study.html`,
    primaryPhrase: "cultureai case study",
  },
  {
    file: "bwl-league-case-study.html",
    canonical: `${SITE_URL}/bwl-league-case-study.html`,
    primaryPhrase: "bwl league case study",
  },
  {
    file: "autoleap-case-study.html",
    canonical: `${SITE_URL}/autoleap-case-study.html`,
    primaryPhrase: "autoleap case study",
  },
  {
    file: "shopify-social-image-automation-case-study.html",
    canonical: `${SITE_URL}/shopify-social-image-automation-case-study.html`,
    primaryPhrase: "shopify social image automation case study",
  },
  {
    file: "tools/index.html",
    canonical: `${SITE_URL}/tools/index.html`,
    primaryPhrase: "free browser tools",
  },
  {
    file: "tools/upwork-proposal-roast.html",
    canonical: `${SITE_URL}/tools/upwork-proposal-roast.html`,
    primaryPhrase: "upwork proposal",
  },
  {
    file: "tools/complexity-coach/index.html",
    canonical: `${SITE_URL}/tools/complexity-coach/`,
    primaryPhrase: "complexity coach",
  },
  {
    file: "tools/saas-metrics-calculator.html",
    canonical: `${SITE_URL}/tools/saas-metrics-calculator.html`,
    primaryPhrase: "saas metrics calculator",
  },
  {
    file: "tools/indexnow-submitter.html",
    canonical: `${SITE_URL}/tools/indexnow-submitter.html`,
    primaryPhrase: "indexnow submitter",
  },
  {
    file: "tools/agents-md-generator.html",
    canonical: `${SITE_URL}/tools/agents-md-generator.html`,
    primaryPhrase: "agents.md generator",
  },
  {
    file: "tools/import-graph-visualizer.html",
    canonical: `${SITE_URL}/tools/import-graph-visualizer.html`,
    primaryPhrase: "import graph visualizer",
  },
  {
    file: "tools/uae-einvoicing-penalty-calculator.html",
    canonical: `${SITE_URL}/tools/uae-einvoicing-penalty-calculator.html`,
    primaryPhrase: "uae e-invoicing penalty calculator",
  },
  {
    file: "tools/uae-einvoicing-deadline-checker.html",
    canonical: `${SITE_URL}/tools/uae-einvoicing-deadline-checker.html`,
    primaryPhrase: "uae e-invoicing deadline checker",
  },
];

function countMatches(value, pattern) {
  return (value.match(pattern) || []).length;
}

function plainText(value) {
  return value.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

for (const page of pages) {
  const pagePath = path.join(ROOT, page.file);
  const html = fs.readFileSync(pagePath, "utf8");
  const title = plainText(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "");
  const description = html.match(/<meta name="description"\s+content="([^"]+)"/i)?.[1] || "";
  const h1 = plainText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
  const checks = [
    [countMatches(html, /<title>/gi) === 1, "must contain exactly one title"],
    [title.length >= 30 && title.length <= 65, `title length is ${title.length}, expected 30-65`],
    [description.length >= 120 && description.length <= 170, `description length is ${description.length}, expected 120-170`],
    [countMatches(html, /<h1[\s>]/gi) === 1, "must contain exactly one h1"],
    [countMatches(html, /<main[\s>]/gi) === 1, "must contain exactly one main landmark"],
    [html.includes(`<link rel="canonical" href="${page.canonical}">`), "canonical is missing or incorrect"],
    [html.includes(`<meta property="og:url" content="${page.canonical}">`), "Open Graph URL is missing or incorrect"],
    [html.includes('name="robots" content="index, follow, max-image-preview:large"'), "robots meta is missing"],
    [countMatches(html, /<script type="application\/ld\+json">/g) >= 1, "JSON-LD is missing"],
  ];

  if (page.primaryPhrase) {
    checks.push([title.toLowerCase().includes(page.primaryPhrase), "primary phrase is missing from title"]);
    checks.push([h1.toLowerCase().includes(page.primaryPhrase), "primary phrase is missing from h1"]);
  }

  for (const [passed, message] of checks) if (!passed) errors.push(`${page.file}: ${message}`);

  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(match[1]);
    } catch (error) {
      errors.push(`${page.file}: invalid JSON-LD (${error.message})`);
    }
  }

  for (const match of html.matchAll(/<img\s+([^>]+)>/gi)) {
    const attributes = match[1];
    if (!/\salt="[^"]+"/i.test(` ${attributes}`)) errors.push(`${page.file}: image has missing or empty alt text`);
    if (!/\swidth="\d+"/i.test(` ${attributes}`) || !/\sheight="\d+"/i.test(` ${attributes}`)) {
      errors.push(`${page.file}: image is missing numeric width or height`);
    }
  }

  for (const match of html.matchAll(/<a\s+([^>]*target="_blank"[^>]*)>/gi)) {
    if (!/rel="[^"]*noopener[^"]*noreferrer[^"]*"/i.test(match[1])) {
      errors.push(`${page.file}: target=_blank link is missing noopener noreferrer`);
    }
  }

  for (const match of html.matchAll(/href="(\/[^"?#]*)(?:[?#][^"]*)?"/g)) {
    const urlPath = match[1];
    const localPath = urlPath === "/" ? "index.html" : urlPath.replace(/^\//, "");
    if (!fs.existsSync(path.join(ROOT, localPath))) {
      errors.push(`${page.file}: broken internal link ${urlPath}`);
    }
  }
}

const serviceLandingPages = [
  { file: "full-stack-development-services-dubai.html", analyticsName: "uae-full-stack-development" },
  { file: "full-stack-development-services-abu-dhabi.html", analyticsName: "abu-dhabi-full-stack-development" },
  { file: "ai-saas-development-services.html", analyticsName: "ai-saas-development" },
  { file: "shopify-app-development-services.html", analyticsName: "shopify-app-development" },
];

for (const landingPage of serviceLandingPages) {
  const landingFile = landingPage.file;
  const landingHtml = fs.readFileSync(path.join(ROOT, landingFile), "utf8");
  if (/"@type":\s*"LocalBusiness"/.test(landingHtml)) {
    errors.push(`${landingFile}: must not claim LocalBusiness without a verified physical business location`);
  }
  if (!/"@type":\s*"Service"/.test(landingHtml) || !/"@type":\s*"FAQPage"/.test(landingHtml)) {
    errors.push(`${landingFile}: Service or FAQPage structured data is missing`);
  }
  if (!landingHtml.includes(`data-service-page="${landingPage.analyticsName}"`)) {
    errors.push(`${landingFile}: service-page analytics identity is missing`);
  }
  if (countMatches(landingHtml, /data-service-cta=/g) !== 4) {
    errors.push(`${landingFile}: expected four tracked service CTAs`);
  }
  if (!landingHtml.includes('data-service-cta="contact" data-cta-location="header"')) {
    errors.push(`${landingFile}: header contact CTA tracking is missing`);
  }
  if (!landingHtml.includes('data-service-cta="contact" data-cta-location="hero"')) {
    errors.push(`${landingFile}: hero contact CTA tracking is missing`);
  }
  if (!landingHtml.includes('data-service-cta="contact" data-cta-location="final"')) {
    errors.push(`${landingFile}: final contact CTA tracking is missing`);
  }
  if (!landingHtml.includes('data-service-cta="book_call" data-cta-location="final"')) {
    errors.push(`${landingFile}: final booking CTA tracking is missing`);
  }
}

const analyticsScript = fs.readFileSync(path.join(ROOT, "assets/js/style.js"), "utf8");
if (!analyticsScript.includes('track("service_cta_click"')) {
  errors.push("assets/js/style.js: service CTA event tracking is missing");
}

const homeHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
if (!homeHtml.includes('href="/full-stack-development-services-dubai.html"')) {
  errors.push("index.html: Dubai full-stack service landing page is not internally linked");
}
if (!homeHtml.includes('href="/ai-saas-development-services.html"')) {
  errors.push("index.html: global AI SaaS service landing page is not internally linked");
}
if (!homeHtml.includes('href="/tools/upwork-proposal-roast.html"')) {
  errors.push("index.html: Upwork Proposal Roast tool is not internally linked");
}
if (!homeHtml.includes('href="/tools/index.html"')) {
  errors.push("index.html: free tools directory is not internally linked");
}
if (!homeHtml.includes('href="/tools/complexity-coach/"')) {
  errors.push("index.html: Complexity Coach tool is not internally linked");
}
if (!homeHtml.includes('href="/tools/saas-metrics-calculator.html"')) {
  errors.push("index.html: SaaS Metrics Calculator tool is not internally linked");
}
if (!homeHtml.includes('href="/tools/import-graph-visualizer.html"')) {
  errors.push("index.html: Import Graph Visualizer tool is not internally linked");
}
if (!/"@type":\s*"ProfilePage"/.test(homeHtml)) {
  errors.push("index.html: ProfilePage structured data is missing");
}

const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
if (!sitemap.includes(`${SITE_URL}/full-stack-development-services-dubai.html`)) {
  errors.push("sitemap.xml: Dubai full-stack service landing page is missing");
}
if (!sitemap.includes(`${SITE_URL}/ai-saas-development-services.html`)) {
  errors.push("sitemap.xml: global AI SaaS service landing page is missing");
}
if (!sitemap.includes(`${SITE_URL}/pricing.html`)) errors.push("sitemap.xml: pricing page is missing");
if (!sitemap.includes(`${SITE_URL}/pakistan.html`)) errors.push("sitemap.xml: Pakistan page is missing");
if (!homeHtml.includes('href="/pricing.html"')) errors.push("index.html: pricing page is not internally linked");
{
  const pricingHtml = fs.readFileSync(path.join(ROOT, "pricing.html"), "utf8");
  if (!/"@type":\s*"OfferCatalog"/.test(pricingHtml) || !pricingHtml.includes('"priceCurrency": "USD"')) {
    errors.push("pricing.html: USD OfferCatalog structured data is missing");
  }
  if (!/"@type":\s*"FAQPage"/.test(pricingHtml)) errors.push("pricing.html: FAQPage structured data is missing");
  if (countMatches(pricingHtml, /data-cta-location="pricing-/g) !== 6) errors.push("pricing.html: expected six tracked package CTAs");
}
for (const caseStudy of ["cultureai-case-study.html", "bwl-league-case-study.html", "autoleap-case-study.html", "shopify-social-image-automation-case-study.html"]) {
  if (!sitemap.includes(`${SITE_URL}/${caseStudy}`)) errors.push(`sitemap.xml: ${caseStudy} is missing`);
  if (!homeHtml.includes(`href="/${caseStudy}"`)) errors.push(`index.html: ${caseStudy} is not internally linked`);
}
if (!sitemap.includes(`${SITE_URL}/blog/index.html`)) {
  errors.push("sitemap.xml: blog index is missing");
}
if (!sitemap.includes(`${SITE_URL}/tools/upwork-proposal-roast.html`)) {
  errors.push("sitemap.xml: Upwork Proposal Roast tool is missing");
}
if (!sitemap.includes(`${SITE_URL}/tools/index.html`)) {
  errors.push("sitemap.xml: free tools directory is missing");
}
if (!sitemap.includes(`${SITE_URL}/tools/complexity-coach/`)) {
  errors.push("sitemap.xml: Complexity Coach tool is missing");
}
if (!sitemap.includes(`${SITE_URL}/tools/indexnow-submitter.html`)) {
  errors.push("sitemap.xml: IndexNow Submitter tool is missing");
}
const toolsDirectoryHtml = fs.readFileSync(path.join(ROOT, "tools/index.html"), "utf8");
if (!toolsDirectoryHtml.includes('href="/tools/indexnow-submitter.html"')) {
  errors.push("tools/index.html: IndexNow Submitter tool is not linked from the tools directory");
}
if (!sitemap.includes(`${SITE_URL}/tools/saas-metrics-calculator.html`)) {
  errors.push("sitemap.xml: SaaS Metrics Calculator tool is missing");
}
if (!sitemap.includes(`${SITE_URL}/tools/import-graph-visualizer.html`)) {
  errors.push("sitemap.xml: Import Graph Visualizer tool is missing");
}
if (!toolsDirectoryHtml.includes('href="/tools/import-graph-visualizer.html"')) {
  errors.push("tools/index.html: Import Graph Visualizer tool is not linked from the tools directory");
}

// Noindex utility pages (not in sitemap.xml, not in tools/index.html).
const noindexUtilityPages = [
  {
    file: "tools/import-graph-report.html",
    canonical: `${SITE_URL}/tools/import-graph-report.html`,
  },
];
for (const utilPage of noindexUtilityPages) {
  const utilPath = path.join(ROOT, utilPage.file);
  if (!fs.existsSync(utilPath)) {
    errors.push(`${utilPage.file}: built utility page is missing in dist/`);
    continue;
  }
  const utilHtml = fs.readFileSync(utilPath, "utf8");
  if (!utilHtml.includes('name="robots" content="noindex, follow"')) {
    errors.push(`${utilPage.file}: noindex robots meta is missing`);
  }
  if (!utilHtml.includes(`<link rel="canonical" href="${utilPage.canonical}">`)) {
    errors.push(`${utilPage.file}: canonical is missing or incorrect`);
  }
  if (countMatches(utilHtml, /<h1[\s>]/gi) !== 1) {
    errors.push(`${utilPage.file}: must contain exactly one h1`);
  }
  if (countMatches(utilHtml, /<main[\s>]/gi) !== 1) {
    errors.push(`${utilPage.file}: must contain exactly one main landmark`);
  }
  if (sitemap.includes(utilPage.canonical)) {
    errors.push(`sitemap.xml: noindex utility page ${utilPage.file} must not be listed`);
  }
  if (toolsDirectoryHtml.includes(`href="/${utilPage.file}"`)) {
    errors.push(`tools/index.html: noindex utility page ${utilPage.file} must not be linked from the tools directory`);
  }
  for (const match of utilHtml.matchAll(/href="(\/[^"?#]*)(?:[?#][^"]*)?"/g)) {
    const urlPath = match[1];
    const localPath = urlPath === "/" ? "index.html" : urlPath.replace(/^\//, "");
    if (!fs.existsSync(path.join(ROOT, localPath))) {
      errors.push(`${utilPage.file}: broken internal link ${urlPath}`);
    }
  }
}

const legacyHostnameFiles = [
  "index.html",
  "portfolio.html",
  "profile.html",
  "thanks.html",
  "ai-saas-development-services.html",
  "shopify-app-development-services.html",
  "shopify-dropshipping-store-setup.html",
  "full-stack-development-services-dubai.html",
  "full-stack-development-services-abu-dhabi.html",
  "cultureai-case-study.html",
  "bwl-league-case-study.html",
  "autoleap-case-study.html",
  "shopify-social-image-automation-case-study.html",
  "pricing.html",
  "tools/index.html",
  "tools/upwork-proposal-roast.html",
  "tools/complexity-coach/index.html",
  "tools/saas-metrics-calculator.html",
  "tools/indexnow-submitter.html",
  "tools/agents-md-generator.html",
  "tools/import-graph-visualizer.html",
  "tools/import-graph-report.html",
  "blog/index.html",
  "blog/_template.html",
  "robots.txt",
  "sitemap.xml",
];
for (const file of legacyHostnameFiles) {
  const base = fs.existsSync(path.join(ROOT, file)) ? ROOT : SOURCE_ROOT;
  const contents = fs.readFileSync(path.join(base, file), "utf8");
  if (contents.includes("mustcode.netlify.app")) {
    errors.push(`${file}: contains the legacy production hostname`);
  }
}

// Internal linking: every indexable page needs real links pointing at it from the
// body of other pages (header, footer and nav links do not count).
{
  const MIN_BODY_INBOUND = 2;
  const htmlFiles = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "assets") walk(full);
      } else if (entry.name.endsWith(".html")) htmlFiles.push(full);
    }
  })(ROOT);
  const toUrl = (file) => "/" + path.relative(ROOT, file).replace(/\\/g, "/").replace(/index\.html$/, "");
  const normUrl = (href, from) => {
    if (/^(mailto:|tel:|javascript:|#)/.test(href)) return null;
    let url = href.split("#")[0].split("?")[0];
    if (/^https?:\/\//.test(url)) {
      if (!url.startsWith(SITE_URL)) return null;
      url = url.slice(SITE_URL.length) || "/";
    } else if (!url.startsWith("/")) {
      url = path.posix.normalize(path.posix.join(path.posix.dirname(from === "/" ? "/x" : `${from}x`), url));
    }
    return url.endsWith("/index.html") ? url.slice(0, -10) : url;
  };
  const indexable = new Set();
  const inbound = new Map();
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const self = toUrl(file);
    if (!/<meta name="robots" content="[^"]*noindex/.test(html) && !/google[0-9a-f]+\.html$/.test(file)) indexable.add(self);
    const body = html
      .replace(/<header[\s\S]*?<\/header>/gi, "")
      .replace(/<footer[\s\S]*?<\/footer>/gi, "")
      .replace(/<nav[\s\S]*?<\/nav>/gi, "");
    const seen = new Set();
    for (const match of body.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
      const target = normUrl(match[1], self);
      if (target && target !== self) seen.add(target);
    }
    for (const target of seen) inbound.set(target, (inbound.get(target) || 0) + 1);
  }
  for (const url of indexable) {
    if (url === "/") continue;
    const count = inbound.get(url) || 0;
    if (count < MIN_BODY_INBOUND) errors.push(`${url}: only ${count} body link(s) point here, need at least ${MIN_BODY_INBOUND}`);
  }
}

if (errors.length) {
  console.error(`Site SEO validation failed with ${errors.length} error(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log("Validated homepage, service pages and free-tool SEO, schema, images, links and sitemap entries.");
