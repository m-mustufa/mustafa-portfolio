// The one list of public profiles. Edit it here and every page updates on build.
// - `sameAs` in each page's Person JSON-LD is replaced from this list (src/lib/legacy.mjs),
//   so Google can link these profiles to the site.
// - Entries with `footer: true` also appear in the site footer (SiteFooter.astro), in this order.
// Add a new profile as one line. Do not edit the `sameAs` arrays inside the HTML pages;
// the build overwrites them.
export const PROFILES = [
  { href: "https://www.linkedin.com/in/muhammad-mustafa-16477a99/", label: "LinkedIn", footer: true },
  { href: "https://github.com/m-mustufa", label: "GitHub", footer: true },
  { href: "https://www.upwork.com/freelancers/mustafafullstack", label: "Upwork", footer: true },
  { href: "https://contra.com/muhammad_mustafa_hg8nbcx2", label: "Contra" },
  { href: "https://clutch.co/profile/ai-saas-mustafa", label: "Clutch", footer: true },
  { href: "https://techbehemoths.com/company/ai-saas-with-mustafa", label: "TechBehemoths" },
  { href: "https://dev.to/aisaaswithmustafa", label: "DEV Community" },
  { href: "https://www.freelancer.com/u/mmustufa", label: "Freelancer", footer: true },
];

export const SAME_AS = PROFILES.map((profile) => profile.href);

export const FOOTER_PROFILES = PROFILES.filter((profile) => profile.footer).map(({ href, label }) => ({ href, label }));
