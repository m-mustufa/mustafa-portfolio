# AGENTS.md — Project & Blog Automation Notes

Read this before making changes. Written so any AI coding agent (Claude, Codex, etc.) picking this repo up cold has full context, not just the previous agent.

## What this project is

Portfolio, blog and free-tools site for Muhammad Mustafa (Remote Full-Stack SaaS & AI Engineer), live at **https://aisaaswithmustafa.com**. The old host `mustcode.netlify.app` redirects there with a 301.

- About 54 public pages: home, portfolio, pricing, profile, 2 service pages, 2 HTML case studies (CultureAI, BWL League), 37 blog posts (listed in `blog/posts.json`) and 7 free tools under `tools/`: AI API cost calculator, AGENTS.md generator, Complexity Coach (Big O), Import Graph Visualizer, SaaS metrics calculator, IndexNow submitter and Upwork proposal roast.
- Pages are hand-written HTML rendered through Astro (see the Astro section). There is no CMS and no database. Netlify Functions handle the server work: the Ask Mustafa assistant, the IndexNow relay, and the LinkedIn and DEV schedulers.
- Hosted on **Netlify**, which builds and deploys automatically on every push to `main`.
- `origin` fetches from Bitbucket. It pushes to both Bitbucket and GitHub (`m-mustufa/mustafa-portfolio`, a **public** repo), so never write private data in tracked files. Details are in "Git / deploy notes".

## Where to work (read first)

- **The live code is the worktree `.worktrees/seo-global-20261119` on branch `astro-migration`.**
  - Production `main` is pushed from there with `git push origin astro-migration:main`, only after the user says yes.
  - **Push `main` on its own first, then `astro-migration` in a separate command after the production deploy has started.** Netlify builds a commit SHA only once: when both refs arrive with the same SHA in one push, sometimes only the branch deploy (preview) runs and production never deploys (happened with 53eaecf and c050eee, 2026-11-27). If that happens, use Netlify, Deploys, Trigger deploy, Deploy site.
  - Before that push, run `git fetch origin` and confirm that `astro-migration` is not behind `origin/main`.
  - After the push, confirm that `git ls-remote origin refs/heads/main` and `git ls-remote github refs/heads/main` show the same SHA.
- Do not build, commit or push from the main checkout `D:\kodlers-website\mustafa-web`. It is on an old branch (`feature/nextjs-service-platform`, last commit 2026-10-18) with uncommitted changes that are not part of the live site, and its local `main` branch is stale.
- The other folders under `.worktrees/` are finished or abandoned task branches. Leave them alone.
- Never commit these:
  - `reports/`: research, the backlink tracker, gallery images and handoff notes.
  - Source PNGs in `assets/img/`.
  - A `blog/saas-mvp-cost.html` diff that only changes line endings.
- Several agent sessions may share these folders. Commit only the files you changed yourself. Never stash, reset or switch branches.

## Working with the user (standing rules)

- Answer in short, simple Roman Urdu: a few bullets, with no long walkthroughs.
- Never push, publish, post, send an email or DM, or submit a form without the user's explicit "yes" for that specific action. The user posts replies on Indie Hackers, DEV and other sites themselves; agents only draft them. Outreach goes out as Gmail drafts only.
- Never print, commit or ask for API keys or tokens in chat. Keys live in Netlify environment variables or Windows user environment variables.
- Never fabricate stats, quotes, results or experience. Do not use the em dash in blog, LinkedIn, pitch or page copy.
- Before building anything commercial or public, research it, explain the keyword or strategy reasoning, and get the user's approval of packages, prices and copy. A pricing section once had to be fully reverted (d6c3e45) because this step was skipped.
- Never buy links or pay for "dofollow" directory listings, and never mass-submit.
- Facts to keep straight:
  - **CultureAI** is a Vite React SPA with an Express API, MongoDB, Clerk, Stripe and OpenAI; it is not Next.js. It has real per-tenant AI token metering (plan-based monthly budgets, atomic reservation, a warning at 80%, and the features keep working without AI when the budget runs out). Its AI providers are Groq, Gemini and OpenAI, and the user says it falls back between them (Groq, then Gemini, then OpenAI; stated 2026-12-19, not yet checked in code, so verify before publishing it on the site). Never call it an "LLM gateway".
  - **BWL League** is Next.js on Vercel. The site says Supabase, which the user has not confirmed yet.

## Astro build: shared header and footer (live on `main` since 2026-11-21)

The pages are still hand-written HTML at their public paths (`index.html`, `pricing.html`, `blog/*.html`, `tools/*.html`), but they are no longer published as-is. Astro (`astro.config.mjs`, `build.format: "preserve"`) renders each one into `dist/` at the exact same URL:

- Each page has `<!--@site-header-->` and `<!--@site-footer-->` markers where its header and footer used to be. `src/components/LegacyPage.astro` swaps them for `src/components/SiteHeader.astro` and `src/components/SiteFooter.astro`. **Edit the nav or footer only in those two components**; never paste header/footer markup back into a page. `blog/_template.html` carries the markers too, so new posts inherit them.
- **Public profiles live in one file, `src/data/profiles.mjs`.** The build replaces the Person JSON-LD `sameAs` array in every page with that list (`applySameAs` in `src/lib/legacy.mjs`) and the footer profile links come from it too (entries with `footer: true`). To add a profile, add one line there. Do not edit the `sameAs` arrays inside the HTML pages; the build overwrites them.
- `src/lib/legacy.mjs` sets the active nav link, the homepage `#about`/`#contact` anchors, header CTA tracking (pages whose `<body>` has `data-service-page`), adds a content hash `?v=` to every local CSS/JS reference (stale cached CSS once broke the live nav), inlines `src/components/site-footer.css`, and swaps `robots` to `noindex, nofollow` on any Netlify context other than production.
- Static files are copied into `dist/` by `src/lib/copy-static.mjs` (assets, blog images, feed, posts.json, sitemap, robots, `_redirects`, `_headers`, verification files and `social/`, which the LinkedIn and DEV scheduled functions read live). Add any new public non-page file there.
- Netlify runs `npm run build` and publishes `dist/` (`netlify.toml`, Node 22.15). Functions and the IndexNow/LinkedIn plugins are unchanged; they read the repo sources and git history.
- `npm run validate:site-seo` builds first and validates `dist/`. `npm run parity` (`scripts/parity-check.js [live | <site URL> | <git ref>]`) compares every page of the live site (default) with `dist/`: SEO tags, JSON-LD, headings, body text, links, images, script and stylesheet URLs, static files, sitemap URLs and every local reference. Use it after any build change, before pushing. A git ref only makes sense for pre-Astro commits (the migration was checked against `0c34889`).
- **One live address per page.** `src/lib/redirects.mjs` appends 301 rules to `dist/_redirects` at build time for every alias of every page (`/pricing` → `/pricing.html`, `/tools/` → `/tools/index.html`, `/index.html` → `/`), read from each page's canonical. Netlify otherwise serves those aliases as 200 copies. New pages are covered automatically; never add these by hand.
- `npm run check:live` (`scripts/live-check.js [--base <url>] [--preview]`) checks the deployed site from outside: every sitemap URL as a browser and as Googlebot, a burst of 8 parallel requests, no `noindex` header or meta, self-canonicals, 301s for aliases, real 404s for made-up URLs, and the homepage CSS/JS. Run it after every production deploy and on a branch preview with `--preview` (which expects noindex).
- Caching: local CSS/JS get a content hash, so their long cache is safe. Images under `/assets/img/*` are cached for a year as immutable with fixed names, so **never replace an image in place**; save the new version under a new file name and update the references.
- Complexity Coach ships its own compiled CSS, so the header uses `md:space-x-6` for it (variant `coach`) and the footer uses plain CSS rather than Tailwind utilities.
- Astro is pinned at 7.3.8. Version 7.4 and later need Node 22.22+, but this machine and `netlify.toml` use 22.15.
- Netlify branch deploys are enabled only for `blog-draft-*` and `astro-migration`. The preview is https://astro-migration--mustcode.netlify.app and is noindexed.
- **Release checklist** for any page or post change:
  1. If posts changed, run `npm run build:feed`.
  2. Run the validators that apply: `validate:blog-seo`, `validate:site-seo`, `validate:linkedin`, `validate:devto`.
  3. Run `npm run build`, then `npm run parity`. Only the intended differences should show.
  4. Get the user's yes, then push.
  5. Wait about a minute for the deploy, then run `npm run check:live`.

## AI API Cost MCP server (`mcp/ai-api-cost-mcp`, added 2026-11-22)

- A stdio MCP server (npm `ai-api-cost-mcp`, published 2026-11-22; official MCP Registry `io.github.m-mustufa/ai-api-cost-mcp`, published 2026-11-24) with three read-only tools: `list_models`, `estimate_cost`, `compare_models`. It runs the website's own calculator module: `npm run sync` (and `prepack`) copies `assets/js/ai-api-cost-calculator.js` into `src/calculator.cjs`, so the page and the MCP server never disagree.
- The site build also publishes `/tools/ai-api-pricing.json` (rates, verified date) from the same module (`src/lib/copy-static.mjs`). The MCP server fetches it on start and falls back to its bundled rates; `AI_API_COST_MCP_OFFLINE=1` skips the fetch.
- **When rates change:** edit `RATE_TABLE` and `RATES_VERIFIED` in `assets/js/ai-api-cost-calculator.js` (and the "Rates verified" text on the page), deploy the site, then `npm run sync` and bump the package version before the next npm release.
- Test with `npm test` inside the package (real MCP client over stdio; compares every number with the calculator).
- **Stale-rates warning (added 2026-12-19, not yet released):** every tool answer adds "these rates were verified N days ago ... may be out of date" when the rates are older than 30 days (`staleRatesNote` in `src/pricing.js`). `AI_API_COST_MCP_TODAY=YYYY-MM-DD` overrides today's date, for tests only. The bundled `src/calculator.cjs` still has the 2026-11-12 rates; run `npm run sync` before the next release (0.1.1), which needs the user for npm 2FA.
- **Releasing a new version:** bump `version` in `package.json` and in both version fields of `server.json`. Then the user runs `npm publish --access public` from the package folder; npm 2FA is a security key that only the user can approve. Wait until `npm view ai-api-cost-mcp version` shows the new version (npm stages new versions for a few minutes). Then run `mcp-publisher publish` from the same folder; it needs `mcp-publisher login github` as m-mustufa first, a device-code flow the user approves. `mcp-publisher` comes from the official releases of github.com/modelcontextprotocol/registry, so check the checksum against the GitHub release digest. The `mcpName` in `package.json` must stay `io.github.m-mustufa/ai-api-cost-mcp`, or the Registry rejects the package.
- **Standalone repo (since 2026-11-24):** public `https://github.com/m-mustufa/ai-api-cost-mcp`, which MCP directories (Glama, Smithery, mcp.so) read. This folder stays the source of truth. After committing changes here, mirror them with `git subtree split --prefix=mcp/ai-api-cost-mcp -b mcp-standalone`, then `git push https://github.com/m-mustufa/ai-api-cost-mcp.git mcp-standalone:main`, then `git branch -D mcp-standalone`. Never edit the standalone repo directly. `glama.json` lists m-mustufa as the Glama maintainer.
- **Where the server is listed (2026-11-24):**
  - **npm:** `ai-api-cost-mcp@0.1.0`.
  - **Official MCP Registry:** listed.
  - **Glama:** approved, claimed and verified. Its admin Dockerfile form takes fields, not a pasted Dockerfile: Node 24, build steps `["npm ci --omit=dev"]` and CMD `["node","src/index.js"]`. Glama adds `mcp-proxy --` in front of the CMD itself, so putting `--stateless` in the CMD breaks the server with "spawn --stateless ENOENT". The env schema has an optional `AI_API_COST_MCP_OFFLINE`.
  - **mcp.so:** free submission through GitHub issue chatmcp/mcpso#7937, still queued. The paid $39 listing was rejected as link buying.
  - **Smithery:** closed to new listings.
- npm and the Registry still point at the monorepo folder. They will show the standalone repo link from the next release (0.1.1), which needs the user for npm 2FA.
- The blog post about building this server is `/blog/build-mcp-server.html`.

## Build step (Tailwind)

Tailwind CSS is **precompiled**, not loaded from a CDN (it was originally, but that's a 124 KiB render-blocking script — see git log for the perf pass that removed it).

```bash
npm install        # first time only
npm run build:css  # rebuild assets/css/tailwind.css after ANY class change in the HTML
```

**If you add or change a Tailwind class anywhere and forget to rebuild, the new class will have no styling on the live site.** This has bitten past sessions — always rebuild before considering an HTML edit done.

## Ask Mustafa / Scope Doctor

- The homepage assistant UI lives in `index.html`, `assets/js/ask-mustafa.js` and `assets/css/ask-mustafa-floating.css`.
- The Netlify backend is `netlify/functions/ask-mustafa.js`; verified portfolio facts come from `netlify/functions/ask-mustafa-knowledge.js`.
- Provider routing is isolated in `netlify/functions/ask-mustafa-providers.js`. Gemini is primary when `GEMINI_API_KEY` exists; Groq is the automatic fallback through `GROQ_API_KEY`. Set `AI_PRIMARY_PROVIDER=groq` or remove the Gemini key to switch back without changing code.
- Optional model overrides are `GEMINI_MODEL` and `GROQ_MODEL`. Never place keys in the repository; configure them in Netlify environment variables.
- `Scope Doctor` accepts a longer rough project idea and returns MVP, postpone, stack, risk, complexity and milestone sections. It must not promise price, timeline or availability.
- Run `npm run test:assistant` after changing prompts, provider routing, input limits or knowledge selection.

## Git / deploy notes

- Bitbucket **deprecated app passwords** (returns HTTP 410). Auth now uses an Atlassian API token stored via the `manager` credential helper (Windows Credential Manager). If push suddenly fails with a 410, the stored token needs replacing — ask the user for a fresh one from Bitbucket → Personal settings → API tokens.
- This clone mirrors approved pushes to both hosts: `origin` fetches from Bitbucket and has Bitbucket plus `https://github.com/m-mustufa/mustafa-portfolio.git` configured as push URLs. Use `git push origin ...` so the same commit reaches both repositories, then verify the target branch SHA on Bitbucket and GitHub. Do not update only one host.
- Never commit secrets (API keys, tokens) to any file in this repo. `.gitignore` already excludes `node_modules/`.
- The user has repeatedly asked for pushes to be a separate, explicit step ("push it") — don't push automatically after every change.

## Blog system (in progress)

**Goal:** an automated pipeline that drafts SEO blog posts on a schedule, generates a relevant image, and notifies the user with a preview link for approval before it goes live. This is being built incrementally — check the state below before assuming any piece exists.

### Decided
- Blog lives at `/blog/` as more static HTML pages (no CMS, no database, consistent with the rest of the site) — this preserves everything already optimized (page speed, zero backend attack surface, Netlify static hosting).
- Posts should NOT auto-publish straight to `main`. Workflow, **built and proven end-to-end**: draft → pushed to a `blog-draft-{slug}` branch → Netlify branch-deploy preview URL (auto, via a `blog-draft-*` wildcard pattern in Netlify's branch-deploy settings) → email notification via Formspree → user reviews the live preview URL → user says "publish it" → branch merged into `main` → pushed → live on production. This full loop has actually run successfully once (see "first real post," below), not just been built and assumed to work.
- Images: try OpenAI's Images API (`gpt-image-1`) if `OPENAI_API_KEY` is set in the environment; otherwise fall back to a zero-cost generated SVG banner in the site's own visual language (no external API, no signup). User does not want to pay for OpenAI yet — the fallback is the default working path today. See `scripts/generate-image.js`.
- Reuse the site's existing design language for post pages (same header/nav/footer, same Tailwind classes, same primary color `#106473`).
- **Content rules, finalized by the user (do not deviate without asking):**
  1. Plain, simple English — explain jargon, don't assume it
  2. Every new blog post must be **1500–1800 words** (not characters). Do not publish outside this range unless the user explicitly approves an exception for that specific post.
  3. Real on-page SEO structure: primary keyword in title/H1/first ~100 words/meta description/at least one H2; proper H2→H3 hierarchy; short paragraphs
  4. Human-toned, not AI-generated: first person ("I"), specific concrete details from real projects, stated opinions/trade-offs, zero AI-filler phrases ("in today's fast-paced world," "moreover," "in conclusion"), no keyword stuffing
  5. Full helpful-content structure: intro stating what the post covers, 2–4 substantive H2 sections, a code snippet where genuinely relevant (technical audience), closing takeaway, internal link to the relevant portfolio project when it fits naturally
  6. Every post must include **exactly 3 relevant images**: one hero image and two contextual in-article images placed beside the sections they explain. Each image must add different, useful context rather than repeat the same scene. Do not publish a long guide with only a hero image unless the user explicitly approves an exception.
  7. Photographic images must look like believable, lightly edited real photography. When people fit the subject, use natural-looking faces, expressions, body language and camera angles. Prefer simple everyday environments with restrained backgrounds. Avoid glossy luxury offices, elaborate workstations, decorative technology props, neon lighting, cinematic staging, perfect studio polish, overly symmetrical compositions and other details that make an image look obviously AI-generated. Do not use graphical diagrams, floating UI cards, 3D illustrations, obvious AI concept art or text-heavy banners unless the user explicitly requests that visual format.
  8. Match image geography to the article's search intent. Use UAE-specific people, locations, clothing, landmarks or visual cues only when the article is genuinely UAE-focused. For a general topic targeting global readers, use geographically neutral and globally relevant people and settings; do not force Dubai skylines, UAE flags or regional styling into the images.
  9. Body images must be context-specific rather than decorative, use descriptive SEO-relevant filenames, alt text and captions, include real `width`/`height`, use `loading="lazy"` and `decoding="async"`, and be optimized as 1200×675 JPEGs when photographic.
  10. Proof and freshness (added 2026-11-28 by the user). Each technical post must:
      - include a short **"Tested with"** line or box near the top listing the real framework, library and runtime versions the advice was checked against (for example Node 22, Next.js 15, TanStack Query 5). Take versions from the real project's `package.json` or official docs, never guess.
      - quote at least one **real error message, log line or warning verbatim** (in a code block) when the post is about fixing or avoiding a problem, because developers search the exact string. Sanitize it first: remove keys, tokens, emails, client or store names and local paths such as `C:\Users\<name>\`, but keep the error text itself unchanged.
      - when the input is a git diff, describe only what the removed and added lines show; never invent logic that is not in the diff.
      - explain **what did not work** first when there was a failed approach, then the fix and the trade-off.
      - have every code snippet **run or type-checked** before publishing; if that is not possible, say so in the draft notes for the user.
      - never fill a missing detail with a guess: leave a `[TODO: ...]` in the draft and ask the user. No `[TODO` may reach a published page.
  - Every post ends with a CTA linking to `/#contact` (default, not explicitly confirmed but matches site convention — flag if user objects)
  - Never fabricate stats/quotes/incidents; describing real general technical experience is fine, inventing specific unverifiable claims is not
- **Topic sourcing**: user explicitly rejected both free trend-scraping (fragile, no official free API) and generic AI topic-chasing. Current approach: do a real web search (`WebSearch` tool) on the chosen technical topic to ground the post in current, accurate information — not just written from training-data memory — with topics chosen from the user's real project stack (CultureAI, BWL League, Apex Logistics, AutoLeap, StartStorez tech). User floated paying for Ahrefs API access for real keyword-volume validation later — not set up, would need user to confirm their plan includes API credits (it's a separate paid add-on from a normal seat) before building against it.

### Blog content enhancement rules (agreed 2026-10-15)

Apply these rules to every new post and to existing posts selected for a meaningful refresh. Do not force the same visual element into every article or make superficial daily edits merely to change its date.

- Match the content format to search intent:
  - comparison / "vs" posts should include a concise comparison table near the definitions when it helps the reader decide;
  - how-to posts should use ordered steps and show prerequisites, verification and failure handling;
  - checklist posts should use a scannable checklist with clear pass/fail or decision criteria;
  - case studies should separate the problem, constraints, implementation, trade-offs and outcome.
- Tables are editorial tools, not mandatory SEO decoration. When used, give them useful column headings, accessible table markup and a mobile-safe presentation.
- Build topic clusters deliberately. Each post should link contextually to its relevant service/hub page and to 2-4 genuinely related articles where useful. Important spoke articles should also link back to the hub or parent guide.
- Internal-link anchor text must be concise and descriptive of the destination. Avoid standalone generic anchors such as "click here" or "read more." A related-article card is acceptable when the entire card link contains the descriptive article title.
- **Related guides (since 2026-12-19):** every post shows 6 related cards, built from `relatedSlugs` in `blog/posts.json` and filled up by tags and category in `scripts/blog-seo.js`. Give a new post `relatedSlugs` (3 or more), and add it to the lists of 2 or 3 older, related posts so it is not under-linked. `validate:blog-seo` needs 5 or more cards, and `validate:site-seo` fails when an indexable page has fewer than 2 body links pointing at it (header, footer and nav links do not count). Tools, pricing, portfolio and case studies carry a "Related reading" block for the same reason.
- Do not use the em dash character (`—`) in blog titles, metadata, visible copy, FAQs or image alt text. Rewrite the sentence with a comma, colon, semicolon, parentheses or a full stop instead.
- Preserve information gain: include first-hand project experience, concrete architecture or implementation decisions, original examples, and honest trade-offs. Do not publish a post that merely paraphrases competing articles.
- Use current, authoritative primary sources for technical, legal, security and platform claims. Verify time-sensitive facts before drafting or refreshing a post.
- Default structured data remains `BlogPosting`/`Article`, `Person` and `BreadcrumbList`. Do not add `FAQPage` schema merely to chase rankings or rich results. Add visible FAQ content only when it genuinely helps readers, and add FAQ markup only when the page and current Google eligibility rules support it.
- Refresh existing posts selectively using evidence: Google Search Console impressions, clicks, CTR, query relevance, ranking position, content staleness or a clear missing section. Prioritize pages already receiving relevant impressions. Do not bulk-add keywords, tables, images or FAQs to every post.
- Change the visible latest `Published` date only after a substantial content improvement, not for spelling fixes, formatting changes or SEO date freshness alone.
- For each refresh, record the reason and improve at least one substantive area: accuracy, missing intent, original experience, comparison/decision support, examples, internal links, visuals or conversion path.

### Built and verified (first real post published as of 2026-07-16)
- `blog/_template.html` — reusable post template. **Uses relative asset/image paths on purpose** (`../assets/...`, `images/{{SLUG}}.jpg`), not root-relative — this lets the user open a draft post directly via `file://` (double-click) and see it fully styled, which is how they've been reviewing drafts. Do not "fix" this back to root-relative; it was deliberately changed after the user hit a broken-styling issue from double-clicking a file.
- `blog/index.html` — the listing page. **Must stay root-relative** (`/assets/...`, `/blog/images/...`) — unlike individual posts, this page previously broke via a static-server clean-URL redirect quirk (`/blog/index.html` → `/blog`) that mangles relative path resolution. Don't unify these two pages onto the same path style; they need different ones for different reasons.
- `blog/posts.json` — **single source of truth** for all published posts (slug, title, metaDescription, heroImageAlt, publishDate, publishDateIso, readingTime), newest first.
- **Social share image (since 2026-11-06):** a post's `og:image`/`twitter:image` is its hero photo (1200×675) unless the manifest entry sets the optional `socialImageFile`, `socialImageWidth`, `socialImageHeight` and `socialImageAlt` fields. The user wants LinkedIn/OG previews to be designed 1200×627 cards in the style of the SaaS Metrics and Complexity Coach cards (dark navy/teal, brand header "AI SAAS WITH MUSTAFA", big title, teal subtitle, pills, domain, and a product/code panel on the right), saved as `blog/images/<slug>-social.jpg`. The in-article photo rules above still apply to the hero and body images; the designed card is only the share image. `validate:blog-seo` checks the tags and that the file exists.
- `scripts/generate-image.js` — image generation, OpenAI-or-fallback as above.
- `scripts/new-post.js` — the full publish pipeline: renders the post page from the template, generates the image, prepends to `posts.json`, then **regenerates** (not string-patches) `blog/index.html`, the homepage "From the Blog" section, and `sitemap.xml` entirely from the manifest. Regenerating from the manifest instead of incrementally patching HTML means it's idempotent and can't drift out of sync.
- Homepage integration: `index.html` has a "From the Blog" section (id `blog-preview`, marker comments `HOME_BLOG_START`/`HOME_BLOG_END`) between the projects section and "Why Work With Me?", showing the latest 3 posts. Both `index.html` and `portfolio.html` nav bars now have a "Blog" link to `/blog/index.html`.
- **Tested end-to-end multiple times**, not just written and assumed working. Bugs found and fixed along the way:
  1. Image paths were root-relative on the listing page's generated cards but that broke via the clean-URL redirect quirk above — fixed by keeping `blog/index.html` root-relative and generating correct paths in `new-post.js`.
  2. `pt-32` top padding didn't clear the header at full (unscrolled) height — the date/reading-time line was hidden behind it. Bumped to `pt-40` in both `_template.html` and `blog/index.html`.
  3. Individual post template originally used root-relative paths too, which broke when the user reviewed by double-clicking the file (`file://` has no site root to resolve `/assets/` against). Switched post pages specifically to relative paths (see above) — this is intentional, not an oversight.
- Requires `@tailwindcss/typography` plugin (installed, added to `tailwind.config.js` content/plugins) for the `prose` classes that style long-form post HTML content.
- Blog pages (listing + post template + the one live post) were missing a mobile hamburger menu entirely — nav was `hidden md:flex` with no toggle button, so mobile users had zero navigation. Fixed by copying the exact hamburger/`#mainNav` pattern from `index.html` into `blog/index.html`, `blog/_template.html`, and the live post page. Any future post generated via `new-post.js` inherits this correctly from the template — no action needed for new posts, this note is only relevant if the template ever gets rewritten.
- `assets/js/style.js` used to assume `#typewriter` and the global `Swiper` always exist, which crashed (thrown error, silently killing the rest of the `window.onload` handler including the header-scroll effect) on any page without them — i.e. every blog page. Now guarded: `if (el) type();` and `if (typeof Swiper !== "undefined" && document.querySelector(".testimonials-swiper"))`. This file is shared site-wide — if you add a new page that includes it, don't assume it's safe by default, but it now is for the current set of pages.

### First real post — published, live, full loop verified (2026-07-16/17)
`blog/stripe-per-seat-billing-multi-tenant-saas.html` — "Stripe Per-Seat Billing: What Actually Breaks," grounded in the user's real CultureAI billing work, researched via `WebSearch` against current Stripe docs rather than written from memory (923 words). Hero image: user supplied a real custom diagram (not the SVG fallback), which was resized/compressed (1.4MB PNG → 141KB JPEG, 1200x675) and dropped in at `blog/images/stripe-per-seat-billing-multi-tenant-saas.jpg`, replacing the placeholder banner on the draft branch before merge.

This went through the full intended pipeline for real, not just a dry run: `new-post.js` → `publish-draft.js` (branch created, pushed, Formspree notification sent) → user reviewed the live Netlify preview URL → user supplied the real image (swapped in on the draft branch, re-pushed) → user said "publish it" → branch merged into `main` → pushed → confirmed live on `mustcode.netlify.app` with a headless-browser check (200 status, zero console errors, homepage blog section present). Treat this as the reference example for how the pipeline is supposed to work.

### Notification + branch-preview flow — built and confirmed working
- **Formspree**: dedicated form "blog-automation", endpoint `https://formspree.io/f/mykrklbg` — separate from the site's real contact form (`xjkrnwyl`).
- **Gotcha already hit once — Formshield spam filter silently ate a real notification**, and this was diagnosed and fixed, not just noticed. The first plain test message delivered fine; a second message containing a URL + imperative phrasing ("Reply to X with...") got auto-classified as spam with zero error on the sending side (`notify.js` logs success once the HTTP request succeeds — Formspree accepts, then filters, so a "sent" log does not guarantee delivery). **Fix applied and confirmed by the user: Formshield toggled OFF in Formspree → blog-automation → Settings → Spam Protection.** Message wording in `publish-draft.js` was also softened as a second layer of defense. If notifications ever seem to silently stop arriving again, check the Formspree Spam tab before assuming the script broke.
- `scripts/notify.js` — POSTs subject+message to the Formspree endpoint above (hardcoded, not a secret).
- `scripts/publish-draft.js` — orchestrator: creates a `blog-draft-{slug}` branch, commits the draft files, pushes, computes the Netlify preview URL, calls `notify.js`, switches back to `main`. **Run successfully for real** (see above), not just built.
- **Netlify branch deploys** (now `blog-draft-*` plus `astro-migration`): confirmed configured by the user — NOT set to "All" (that was flagged as a real risk: it would auto-deploy every branch in the repo, including old unrelated feature branches like `dev`/`cv-pdf-update`, to a public-but-unlisted URL). Set instead to **"Let me add individual branches"** with the pattern **`blog-draft-*`** — Netlify's dashboard does support wildcard patterns in that field, confirmed working. Only branches matching that pattern get a preview URL; everything else stays undeployed. Don't change this to "All" without discussing it again.
- **Keep draft branch names short.** A later Angular post used its very long SEO slug as the `blog-draft-*` branch name. The resulting Netlify branch-deploy hostname exceeded DNS label limits and could not resolve, even though the branch push itself succeeded. Use a concise branch slug for previews (and preferably concise public post slugs too); do not assume an arbitrary SEO slug is safe to embed in a Netlify subdomain.

### Additional published posts (2026-07-17)
- `blog/supabase-rls-multi-role-apps.html` — “Supabase RLS for Multi-Role Apps: What I Learned,” grounded in BWL League and current official Supabase documentation. Published through the preview/approval flow with a user-supplied RLS diagram compressed to a 1200×675 JPEG.
- `blog/extjs-angularjs-to-modern-angular-migration-version-upgrade-v8-to-v19-enterprise-dashboard-modernization.html` — “Angular Migration: ExtJS and AngularJS to Angular 19,” grounded in the user's Angular v8–v19 and SaaS modernization experience and current official Angular documentation. The preview hostname failed because the branch name was too long (see warning above), but the user explicitly approved publication; it was merged into `main`, pushed, and the production URL was verified with HTTP 200.

### Later posts (status 2026-11-24)
- `blog/posts.json` has 37 posts. The newest are `build-mcp-server` (2026-11-24) and `saas-mvp-cost` (2026-11-22). Posts are now published by fast-forwarding `astro-migration` into `main` after the user approves the preview. Each new post gets a `social/linkedin.json` entry with a `publishAt` the user chose, and an optional `social/devto.json` entry.

### Still to build
- **DEV automation:** approved and built on 2026-11-25. See "RSS feed and DEV Community cross-posting".
- The actual scheduled agent/cron trigger that calls `new-post.js` + `publish-draft.js` automatically (mechanism: the `/schedule` skill) — not set up yet. The manual pipeline is proven; this is "just" wiring a cron to invoke it.
- **Posting cadence, finalized 2026-07-17**: publish **2–3 strong posts per week**, not 1–2 posts daily. Suggested rhythm: one detailed technical guide early in the week, one project lesson/case study midweek, and an optional focused troubleshooting post on the weekend. Every post must target a distinct long-tail keyword, use real project experience, and link naturally to related posts/projects. Do not trade quality for volume or revert to daily publishing without asking.
- **Global-first strategy, decided 2026-11-19 (replaces the 75/25 mix below):**
  - Positioning: "Remote Full-Stack SaaS & AI Engineer". The UAE is a market the site serves, not the headline.
  - Effort split: about 70% global (MCP and AI agents, AI API pricing, Angular, Supabase vs Firebase, SaaS cost guides, case studies) and 30% UAE compliance (e-invoicing, PDPL, UAE PASS).
  - No new city pages, and no fake UAE address for a Google Business Profile.
  - Judge results on non-Pakistan, non-brand search data. The research and plan are in `reports/` in the main checkout and are not tracked.
- **Content geography mix, confirmed 2026-10-18**: target approximately **75% globally searchable technical content and 25% UAE-specific content** over each rolling group of 8–12 new posts. Global posts should target problems relevant across markets; UAE posts should address genuine regional search intent, regulations, integrations, or buyer needs. Do not force UAE wording into global topics merely to satisfy the ratio.
- **Topic-picking logic for automatic runs**: right now topic selection happened manually (I picked "Stripe per-seat billing" myself, grounded in the user's project list). For a real cron loop, need either a maintained backlog of remaining real topics (recommended — see project list in "Topic sourcing" above) or some logic to pick the next one and avoid repeats. Not built yet.
- Ahrefs API integration for topic validation, if the user confirms their plan has API access — not pursued further after the initial conversation, no action taken.

## Possible future: JS framework migration + admin panel

**Update 2026-11-21:** the framework question is settled. Astro was chosen over Next.js and has been live since 2026-11-21; see the Astro section. The admin panel has still not been started, so the notes below matter only for that.

User asked about converting the static site to a JS framework with an admin panel for adding projects/content without editing code, with two hard constraints: **no SEO/speed regression, no paid services**.

Key point already established with the user: a framework migration does not *improve* SEO/speed over the current static HTML — this site is already near the ceiling (a few dozen KB of CSS, no framework overhead). The migration is justified purely by content-management convenience, and can only ever *match* current performance (via static export), never beat it. Framed this way to the user already — don't re-litigate, just don't regress it either if this gets built.

Recommended direction (not yet agreed/started):
- **Next.js in static export mode** (matches user's existing stack knowledge, pre-renders to plain HTML at build time, free on Netlify)
- **Admin panel**: two options discussed, neither decided —
  1. **Decap CMS** (free, git-backed, form UI at `/admin` that commits to the repo and triggers a rebuild) — best "add project in seconds" UX, but built primarily around GitHub/GitLab; Bitbucket backend support is less mature, so this likely implies moving the git remote off Bitbucket to GitHub (also free)
  2. **Custom-built admin** (auth-gated form → writes a `projects.json` → git commit), same pattern as the blog pipeline above — more work upfront, zero third-party dependency
- User has not chosen between these, and has not committed to moving off Bitbucket. Do not start implementation — this needs to be scoped as a real file-by-file plan first, given it's larger than everything else built in this project combined.

## SEO/perf conventions established this project (apply to any new pages, including blog posts)

- Every page needs: unique `<title>` (~60 char budget), meta description (~150–160 chars), canonical link, OG + Twitter tags, single `<h1>`, one `<main>` landmark, `robots.txt`/`sitemap.xml` entries.
- Every `<img>` needs real `width`/`height` attributes (not just CSS sizing) and descriptive, non-generic `alt` text — this project had 10 images sharing one useless alt text and it was flagged by Lighthouse.
- Every `target="_blank"` link needs `rel="noopener noreferrer"`.
- Images: convert to JPEG for photos/screenshots (not PNG — this project had multiple 1.5MB+ PNGs that dropped to ~150KB as JPEG with no visible quality loss), keep PNG only for real transparency.
- Don't fabricate or pad real testimonial/review content — trim for length if needed, never invent quotes.

## Google Search Console / indexing state

- **Current state (2026-11-24):**
  - The property is the domain property `sc-domain:aisaaswithmustafa.com`.
  - `https://aisaaswithmustafa.com/sitemap.xml` is submitted. Google last read it on 2026-11-22: 51 URLs, 0 errors.
  - Check it with `node scripts/gsc.js sitemaps`.
  - Requesting indexing stays a manual job for the user, limited by a daily quota.
  - The bullets below about `mustcode.netlify.app` are history from July.
- Search Console property is the exact URL-prefix property `https://mustcode.netlify.app/`.
- `/sitemap.xml` is submitted successfully. After resubmitting the same `sitemap.xml` path from the top-level **Add a new sitemap** form, Google reread it on July 17 and the discovered-page count increased from 2 to 5. The sitemap detail page only offered **Remove sitemap**; resubmission was done from the main Sitemaps screen. Do not remove the successful sitemap.
- The URL Inspection **Request indexing** action has a daily quota. The user hit “Quota Exceeded”; this is a Google limit, not a site error. Do not keep retrying. Wait for the quota reset and request indexing only for the newest/highest-priority URL if needed.
- A successful sitemap queues URLs for discovery/crawling but does not guarantee immediate indexing or ranking. Allow several days (roughly a week before treating it as a problem), and use the Page Indexing report rather than repeatedly resubmitting.
- Ranking strategy agreed with the user: prioritize original, experience-backed posts; descriptive contextual internal links; clear author credibility/bylines; narrow long-tail keywords; and legitimate backlinks/sharing. Never buy links, spam submissions, or mass-produce thin posts.

## Free tools usage tracking

- Each free tool sends a Google Analytics `tool_used` event through `window.siteAnalytics.track` (defined in `assets/js/style.js`), so it is only sent on production after the visitor accepts analytics. Parameters: `tool_name` (`upwork_proposal_roast`, `complexity_coach`, `saas_metrics_calculator`, `indexnow_submitter`, `import_graph_visualizer`), `tool_action` (`roast`, `analyze`, `preset`, `calculate`, `sample`, `verify`, `submit`, `export`) and, where useful, `tool_result` (verdict, confidence, `key_found`/`key_not_found`, `http_<status>`, `ok`/`cycles_found`/`error`).
- Never send what the visitor typed or dropped: proposal text, code, file names, paths, package names, revenue numbers, domains, keys or URLs.
- Only real user actions count (bot filtering, suggested on Indie Hackers): click and input events must have `isTrusted`. Browsers mark every `submit` event as trusted, even one started by `requestSubmit()`, so form submissions check the submit button's click instead.
- The SaaS calculator updates on every keystroke, so it sends each action at most once per page view.
- Complexity Coach is a Vite app: change `tool-apps/complexity-coach/src`, then run `npm ci` (first time) and `npm run build` in that folder to regenerate `tools/complexity-coach/`.
- Import Graph Visualizer (`/tools/import-graph-visualizer.html`) has a companion full-report page at `/tools/import-graph-report.html` (`noindex, follow`, `X-Robots-Tag: noindex`, not in `sitemap.xml` or `tools/index.html`). The tool opens it in a new tab without `noopener` (same-origin only) and passes a sanitized structured-clone copy of the analysis in memory via strict same-origin `postMessage` (`igv-report-request` / `igv-report-data`), with zero storage or network transmission.
- To see per-tool usage in GA4, register `tool_name`, `tool_action` and `tool_result` as event-scoped custom dimensions (Admin, Custom definitions).

## LinkedIn auto-share

- The local Netlify build plugin `netlify/plugins/linkedin` (registered in `netlify.toml`) runs on `onSuccess` after a production deploy. When the deploy adds a new blog post (a slug in `blog/posts.json` that was not there at `CACHED_COMMIT_REF`) or a new tool page under `tools/` that is in `sitemap.xml`, it shares that one item on the user's personal LinkedIn profile. At most one LinkedIn post per deploy; others are listed in the deploy summary as not shared.
- LinkedIn app: "AI SaaS with Mustafa Publisher" in the LinkedIn Developer Portal, associated with the Kodlers page, with the self-serve products Share on LinkedIn (`w_member_social`) and Sign In with LinkedIn using OpenID Connect (`openid`, `profile`). Posts go to the member's own profile, not the Kodlers page.
- Netlify environment variables (never in the repo, never pasted in chat):
  - `LINKEDIN_ACCESS_TOKEN` (secret): from the LinkedIn Token Generator with scopes `openid profile w_member_social`. It lasts 60 days and cannot be refreshed automatically for this app type.
  - `LINKEDIN_TOKEN_CREATED` (YYYY-MM-DD): the deploy summary warns from day 50.
  - `LINKEDIN_AUTO_POST=true`: master switch; without it nothing is shared.
  - `LINKEDIN_DRY_RUN=true`: shows the post text in the deploy summary without sharing.
  - Optional `LINKEDIN_API_VERSION` (YYYYMM, default in the plugin) when LinkedIn retires a version, and `LINKEDIN_PERSON_URN` to skip the userinfo lookup.
- **Format (agreed with the user 2026-11-10):** an image post, like the user's own SaaS Metrics Calculator post. The image is the page's own `og:image` (read from the built page; it must be a file on this site), uploaded through the Images API. The link goes inside the text (LinkedIn shortens it). If the image upload fails, nothing is posted.
- **Text comes only from `social/linkedin.json`**, keyed by site path (`/blog/<slug>.html`, `/tools/<name>.html`). A new post or tool without a complete entry is **not shared**; the deploy summary lists it under "LinkedIn text incomplete". Nothing generic or templated is ever posted. Entry shape:
  - `hook`: one punchline line (up to 150 characters)
  - `intro`: one or two lines on what it is and who it is for (up to 300)
  - `points`: 2 or 3 short benefit lines (shown with →)
  - `cta`: optional, defaults to "Read the guide" (posts) or "Try it free" (tools)
  - `hashtags`: single words, no spaces (`SEO`, `NextJs`). The validator allows 3 to 7; **the user wants 7 per post** (decided 2026-11-11).
- When publishing a post or tool, write its entry in the same commit, in the user's voice, with no em dash. Choose the hook, wording and hashtags from the page's target keywords and current keyword data (Bing helper, live search). LinkedIn has no trending-hashtag API, so never claim a hashtag is "trending" without evidence.
- Before publishing, run `npm run validate:linkedin`, and preview the exact post with `node scripts/validate-linkedin.js --preview /blog/<slug>.html` (in Git Bash prefix `MSYS_NO_PATHCONV=1`). Show the preview to the user with the page.
- Text is escaped for LinkedIn's little text format; `#Hashtags` stay hashtags.
- If the previous manifest cannot be read, the plugin does nothing rather than treating every post as new. Errors are shown in the deploy summary and never fail the deploy. Tests: `npm run test:linkedin` (mocked API, nothing is sent).
- **Scheduling (since 2026-11-11):** LinkedIn's API has no scheduled posts, so add `"publishAt": "2026-11-12T15:00:00+05:00"` (ISO time with a timezone; the user is in Pakistan, UTC+5) to the entry. The deploy plugin never shares an entry with `publishAt`; it lists it as scheduled. The Netlify scheduled function `netlify/functions/linkedin-scheduled.mjs` runs every 15 minutes on the published production deploy, reads the live `social/linkedin.json` and page, and shares at most one due entry per run, only within 24 hours of its time. It uses the same `LINKEDIN_*` variables (they must include the Functions scope; Netlify applies variable changes to functions only after a new deploy).
- The Netlify Blobs store `linkedin-scheduled` records each scheduled path as `posting`, `posted`, `failed` (retried up to 3 runs, only when no post can exist) or `unknown` (a network error during the post request; never retried, check LinkedIn by hand). In dry run nothing is recorded, so the post still goes out once dry run is switched off within the 24 hours. Results are in Netlify, Logs, Functions, `linkedin-scheduled`; **Run now** there runs it immediately.
- **Netlify Blobs keys must not start with "/".**
  - `set`/`setJSON` throw "Blob key must not start with forward slash (/)". Reads do not throw, so the bug stays hidden.
  - Until commit 5082690 (2026-11-24), the scheduler used the site path as the key. Every scheduled LinkedIn post from Nov 13 to Nov 24 failed silently because of it.
  - The key is now the path without its leading slash (`scheduleKey()` in `netlify/plugins/linkedin/linkedin.js`, `storeKey()` in `netlify/lib/devto.js`).
  - The fake stores in the tests throw the same error, so a regression fails `npm run test:linkedin` and `npm run test:devto`.
- **Always set `publishAt`.** An entry without it is shared on LinkedIn immediately at deploy. Ask the user for the day and time first.
- **Keep Mondays free.** The user posts by hand on Mondays.
- Schedule one post per day, so that no two entries are due within the same 24 hours.
- The current schedule is whatever `social/linkedin.json` holds.

## RSS feed and DEV Community cross-posting

- `blog/feed.xml` is an RSS 2.0 feed of the 20 newest posts with the full article (absolute links) and the hero photo as enclosure. `scripts/blog-feed.js` builds it from `blog/posts.json`; `new-post.js` runs it after every new post and `--refresh`, and `npm run build:feed` rebuilds it by hand. `npm run test:feed` also fails when the committed feed is stale. The blog index advertises it with `<link rel="alternate">` (post pages do not, so a template change does not touch every post and trigger IndexNow for all of them).
- Selected posts are cross-posted to DEV Community (dev.to) by the scheduled function `netlify/functions/devto-scheduled.mjs` (every 15 minutes, production only), logic in `netlify/lib/devto.js`. Only posts listed in `social/devto.json` are cross-posted (opt-in): `{ "/blog/<slug>.html": { "tags": [1-4 lowercase words], "publishAt": "ISO time with timezone" } }`. Each is published once at or after `publishAt`, within 3 days, with `canonical_url` set to the original post (so Google keeps crediting this site), the hero photo as cover and a closing link back to the blog.
- Duplicate protection: before creating an article the function lists the account's articles and skips any whose `canonical_url` is already the post. The Netlify Blobs store `devto-syndicated` caps retries at 3.
- Netlify variables (Functions scope): `DEVTO_API_KEY` (secret, from DEV Settings, Extensions, DEV Community API Keys), `DEVTO_AUTO_POST=true` (master switch), `DEVTO_DRY_RUN=true` (log the article only). Never print, commit or ask for the key in chat.
- When publishing a technical post that suits developers, add its `social/devto.json` entry in the same commit with a time the user approves. Check with `npm run validate:devto` and preview the Markdown with `node scripts/validate-devto.js --preview /blog/<slug>.html`. Tests: `npm run test:devto` (mocked API).
- Live since 2026-11-20 (dry run off). The account is https://dev.to/aisaaswithmustafa.
- **Full automation (approved and built 2026-11-25):**
  - **New posts:** `new-post.js` calls `scripts/devto-plan.js`, which adds the post's `social/devto.json` entry in the same draft commit. The entry goes out at 15:00 PKT two days after the blog date, so Google sees the original first; if that day is taken, it moves to the next free day. Tags and series are picked from the title, slug and tags.
  - **Steering a draft:** the draft JSON can set `"devto": false` (never cross-post) or `"devto": { "tags": [...], "series": "..." }` (override the picks).
  - **UAE-only posts:** posts whose title or slug names the UAE, Dubai or Abu Dhabi are skipped, because DEV readers are global developers. A `devto` field in the draft overrides the skip.
  - **Series:** an entry can have an optional `series`, which DEV uses to group articles. Keep the names identical: "MCP and AI Agents" and "SaaS Billing with Stripe". Articles already on DEV were not edited.
  - **One article a day:**
    - `validate:devto` fails when two upcoming entries share a Pakistan-time day.
    - The function also waits while the account's newest DEV article is under 20 hours old. The post stays due for 3 days.
  - **Backfill:** 12 older technical posts go out one per Tuesday at 15:00 PKT, from 2026-12-08 to 2027-02-23. They are listed in `social/devto.json`.
  - **Weekly comment replies:** `npm run devto:comments` lists comments that have no reply from the account (public API, no key). The scheduled task `devto-comment-replies-weekly` runs on Tuesdays at about 11:00 PKT, only while the desktop app is open. It writes reply drafts to `reports/devto-comments/<date>.md`, and the user posts them by hand. To leave a spam comment out, add its id to `reports/devto-comments/ignore.json`.
- DEV sometimes replaces the tags we send with its own.
- The public list `dev.to/api/articles?username=aisaaswithmustafa` is cached and can miss a new article for a long time. To check one post, fetch `https://dev.to/api/articles/aisaaswithmustafa/<slug>` or the article URL directly.
- Comments can be read without a key: `dev.to/api/comments?a_id=<article id>`.

## Backlink engine (semi-automatic, since 2026-11-22)

- Fully automatic link building would be spam. Instead, agents research opportunities and write **Gmail drafts**, and the user reviews and sends them.
- The files live in the main checkout under `reports/backlinks/` and are not tracked:
  - `README.md`: rules and pitch format.
  - `tracker.md`: every opportunity and its status (`draft`, `sent`, `you`, `verify` and so on), plus the link-count history.
  - `bing-links.js`: inbound links from the Bing API.
- The scheduled task `backlink-engine-weekly` runs on Mondays at about 10:10 PKT, only while the desktop app is open. It finds up to 10 opportunities, writes at most 5 drafts and updates the tracker.
- Pitches are 70 to 120 words, sent only to published editorial addresses, with no em dash.

## Bing and other IndexNow search engines

- Bing Webmaster Tools and IndexNow are free; do not use a paid GSC Wizard workflow for this site.
- The public IndexNow ownership key is stored at `/0ddd3c5e36d62ab4cdac47fc97190e4f.txt`. It is intentionally public and is not a credential or secret.
- **Pings are automatic since 2026-11-06.** The local Netlify build plugin `netlify/plugins/indexnow` (registered in `netlify.toml`) runs on `onSuccess`, after a production deploy is live. It diffs `CACHED_COMMIT_REF..COMMIT_REF`, keeps only changed HTML files whose URL is listed in `sitemap.xml`, verifies the live key file and submits them. Branch deploys and previews are skipped, and errors are logged in the deploy summary without failing the deploy. Do not also ping the same URLs manually after a normal deploy. Tests: `npm run test:indexnow`.
- Manual fallback (for example when the deploy summary shows "Not submitted"): after a production deployment is live and its changed URLs return the expected status, notify IndexNow with `node scripts/submit-indexnow.js --url <production-url> --submit`. Repeat `--url` for multiple changed URLs.
- The public **IndexNow Submitter** free tool (`tools/indexnow-submitter.html`, `assets/js/indexnow-submitter.js`) is for visitors' own sites. Its relay `netlify/functions/indexnow-submit.js` checks the visitor's key file (public hosts only, no redirects, private IPs refused) and forwards up to 100 URLs to `api.indexnow.org`, with a per-IP rate limit. It stores nothing.
- For a dated batch, use `node scripts/submit-indexnow.js --sitemap --since YYYY-MM-DD --submit`. Sitemap mode intentionally requires `--since`; never submit the complete unchanged sitemap after every deploy.
- Run without `--submit` first to review the exact URL list. Draft branches and preview URLs must never be sent to IndexNow.
- An accepted `200` or `202` response means the change notification was received; it does not guarantee indexing or ranking. Do not repeatedly submit unchanged URLs.
- Read-only Bing Webmaster API helper: `node scripts/bing-webmaster.js keyword "<phrase>" --country all|us|ae`, plus `related`, `queries`, `pages` and `sites`. The key is the user's `BING_WEBMASTER_API_KEY` Windows user environment variable; never print, commit or ask for it in chat. Bing keyword numbers are Bing-only impressions for the last 3 months; treat them as directional, and check intent with `related` before targeting a phrase (for example "ltv calculator" is mostly mortgage loan-to-value intent).
- Read-only Google Search Console API helper: `node scripts/gsc.js summary|pages|queries --start YYYY-MM-DD --end YYYY-MM-DD [--vs-start ... --vs-end ...]`, `inspect <url>` or `inspect --sitemap` (index status, 2,000 per day), `sitemaps` and `sites`. It authenticates as a Google Cloud service account (`gsc-reader`, project `aisaas-gsc`) that is a **Restricted** user on the property, with the `webmasters.readonly` scope. The JSON key lives outside the repo; its path is `GSC_KEY_FILE` (process or Windows user environment), default `D:\keys\gsc-reader.json`. Never print, commit or ask for the key in chat. Comparisons show impressions per day so ranges of different lengths compare fairly. The API cannot request indexing; that stays a manual Search Console action. Tests: `npm run test:gsc`.
- Keep Bing Webmaster Tools connected to the existing Google Search Console property and keep `https://aisaaswithmustafa.com/sitemap.xml` submitted there. Browser/account verification is a separate one-time user-authorized step.
