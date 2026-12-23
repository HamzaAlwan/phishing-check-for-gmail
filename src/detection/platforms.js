import { describeHostname } from "./domains.js";

// Form and site builders that publish user pages on a path of their own host. Each entry was checked against the
// service's own help pages (sources in the commit messages); keep the list short and verified.
const USER_CONTENT_PATHS = [
  { host: "docs.google.com", path: "/forms/", name: "Google Forms" },
  { host: "forms.gle", path: "/", name: "Google Forms" },
  { host: "sites.google.com", path: "/", name: "Google Sites" },
  { host: "forms.office.com", path: "/", name: "Microsoft Forms" },
  { host: "form.jotform.com", path: "/", name: "Jotform" },
  // Typeform publishes forms at form.typeform.com/to/<id> and, on paid plans, at <account>.typeform.com/to/<id>. Only
  // the /to/ path counts, and only one label below typeform.com; www is Typeform's own site.
  { host: "typeform.com", path: "/to/", name: "Typeform", accountSubdomain: true },
];
// Where the large file services put a file or folder one of their users shares. A link here asks before opening for a
// new sender (unvouched.js, click-risk.js); it adds no points, because sharing a file is ordinary.
const SHARED_FILE_PATHS = [
  { host: "drive.google.com", paths: ["/file/", "/drive/folders/", "/open"] },
  { host: "docs.google.com", paths: ["/document/", "/spreadsheets/", "/presentation/"] },
  { host: "www.dropbox.com", paths: ["/s/", "/scl/", "/sh/"] },
  { host: "onedrive.live.com", paths: ["/"] },
  { host: "1drv.ms", paths: ["/"] },
];

export function isSharedFile(url) {
  const entry = SHARED_FILE_PATHS.find(({ host }) => host === url.hostname);
  // The bare front page is the service's own.
  return Boolean(entry) && url.pathname !== "/" && entry.paths.some((path) => url.pathname.startsWith(path));
}

export const ACCOUNT_LABEL = /^[a-z0-9-]+$/u;

function hostMatches(entry, host) {
  if (!entry.accountSubdomain) return entry.host === host;
  if (!host.endsWith("." + entry.host)) return false;
  const label = host.slice(0, -(entry.host.length + 1));
  return label !== "www" && ACCOUNT_LABEL.test(label);
}
// Private suffixes whose subdomains are an organisation's own sign-in portal, not a published page.
const NOT_PAGES = new Set(["awsapps.com"]);

// A page that anyone can publish: a subdomain of a shared host (a private suffix such as pages.dev or web.app) or a
// path on a listed form or site builder. Returns { name, host } or null.
export function userContentPage(url, destination = describeHostname(url.hostname)) {
  const host = destination.host;
  const listed = USER_CONTENT_PATHS.find(
    (entry) =>
      hostMatches(entry, host) && url.pathname.startsWith(entry.path) && url.pathname.length > entry.path.length,
  );
  if (listed) return { name: listed.name, host, listed: true };
  if (destination.isPrivate && destination.domainWithoutSuffix && !NOT_PAGES.has(destination.publicSuffix)) {
    return { name: destination.publicSuffix, host };
  }
  return null;
}
