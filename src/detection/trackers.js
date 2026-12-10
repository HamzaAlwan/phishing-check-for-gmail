import { describeHostname } from "./domains.js";

// China, Singapore, the United States and Germany: the four that exist (probed 2026-12-10).
const DIRECT_MAIL_HOSTS = ["dm-cn.aliyuncs.com", "dm-sg.aliyuncs.com", "dm-us.aliyuncs.com", "dm-de.aliyuncs.com"];
const DIRECT_MAIL_PATH = "/trace/v1/report";

const TRACKERS = [
  { suffix: "awstrack.me", name: "Amazon SES" },
  { suffix: "sendgrid.net", name: "SendGrid" },
  { suffix: "mandrillapp.com", name: "Mailchimp Transactional" },
  { suffix: "list-manage.com", name: "Mailchimp" },
  { suffix: "pstmrk.it", name: "Postmark" },
  { suffix: "spgo.io", name: "SparkPost" },
  { suffix: "brevolinks.com", name: "Brevo" },
  { suffix: "customeriomail.com", name: "Customer.io" },
  { suffix: "bhclick.com", name: "Beehiiv" },
  { suffix: "link.mail.beehiiv.com", name: "Beehiiv" },
  { suffix: "brz.ai", name: "Braze" },
  { suffix: "rs6.net", name: "Constant Contact" },
  { suffix: "klclick.com", name: "Klaviyo" },
  { suffix: "klaviyomail.com", name: "Klaviyo" },
  { suffix: "exacttarget.com", name: "Salesforce Marketing Cloud" },
  { suffix: "links.iterable.com", name: "Iterable" },
  { suffix: "links.eu.iterable.com", name: "Iterable" },
  { suffix: "hubspotlinks.com", name: "HubSpot" },
  { suffix: "safelinks.protection.outlook.com", name: "Microsoft Defender Safe Links" },
  { suffix: "urldefense.proofpoint.com", name: "Proofpoint" },
  { suffix: "urldefense.com", name: "Proofpoint" },
  { suffix: "t.co", name: "X" },
  { suffix: "mlsend.com", name: "MailerLite" },
  { suffix: "mlsend2.com", name: "MailerLite" },
  { suffix: "mjt.lu", name: "Mailjet" },
  { suffix: "acemlna.com", name: "ActiveCampaign" },
  { suffix: "acemlnb.com", name: "ActiveCampaign" },
  { suffix: "acemlnc.com", name: "ActiveCampaign" },
  { suffix: "intercom-clicks.com", name: "Intercom" },
  { suffix: "mimecast.com", name: "Mimecast URL Protect" },
  { suffix: "linkprotect.cudasvc.com", name: "Barracuda Link Protection" },
  { suffix: "secure-web.cisco.com", name: "Cisco Secure Email" },
  // Google's own short-link host in its mail and help pages; Google's documentation names it nowhere (searched
  // 2026-11-26). Sources: IRONSCALES, "Is It Legit? 10 Real Domains Attackers Borrow" (2026-10-07: "short links
  // inside Google's own emails and support content", on Google's network AS15169); urlscan.io scan of 2026-04-05
  // (c.gle 302 to support.google.com). A brand the sender doesn't own, shown over one, still counts as a mismatch.
  // The same report says attackers borrow these links, so the entry counts only in mail from Google's own domain.
  { suffix: "c.gle", name: "Google", senders: ["google.com"] },
  // Alibaba Cloud Direct Mail click tracking. Alibaba's help page on data tracking says the original link "becomes a
  // parameter of the collection-service link", which then redirects to it (help.aliyun.com/zh/direct-mail/
  // how-do-i-enable-the-data-tracking-feature); it names no host. Each host was checked on 2026-12-10: it resolves to
  // Alibaba's mail service (alimail-access-agent…aliyun.com), its certificate belongs to Alibaba (China) Technology
  // (mail.aliyun.com), and it refuses a link whose signature is wrong, so only links Direct Mail made redirect.
  ...DIRECT_MAIL_HOSTS.map((suffix) => ({ suffix, name: "Alibaba Cloud Direct Mail" })),
];

const MARKETO = /^mkto-[a-z]\d{4}\.com$/u;

function hostOf(url) {
  return url.hostname.toLowerCase().replace(/\.$/u, "");
}

// An entry with `senders` is a tracker only in mail from one of those organisations' domains.
export function findTracker(url, { senderOrganization } = {}) {
  const host = hostOf(url);
  const known = TRACKERS.find(
    ({ suffix, senders }) =>
      (host === suffix || host.endsWith("." + suffix)) && (!senders || senders.includes(senderOrganization)),
  );
  if (known) return { host, name: known.name };
  return MARKETO.test(describeHostname(host).organization) ? { host, name: "Marketo" } : null;
}

function webUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//iu.test(value)) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function decoded(value) {
  try {
    return webUrl(decodeURIComponent(value));
  } catch {
    return null;
  }
}

function ses(url) {
  const parts = url.pathname.split("/");
  const marker = /^(C?L)([01])$/u.exec(parts[1] ?? "");
  if (!marker) return null;
  return decoded(parts[marker[2] === "1" && marker[1] === "CL" ? 3 : 2] ?? "");
}

function proofpoint(url) {
  const rest = url.pathname + url.search + url.hash;
  const v3 = /^\/v3\/__(.+?)__;/u.exec(rest);
  if (v3) return v3[1].includes("*") ? null : webUrl(v3[1]);
  const value = url.searchParams.get("u");
  if (!value) return null;
  if (url.pathname.startsWith("/v1/")) return webUrl(value);
  return decoded(value.replaceAll("-", "%").replaceAll("_", "/"));
}

// Redirect pages of major sites that carry their destination in plain view. Each form was checked against a public
// description of it (sources in the change's progress notes). Keep the list short and verified.
const REDIRECTORS = [
  { hosts: ["l.facebook.com", "lm.facebook.com", "www.facebook.com"], path: "/l.php", param: "u", name: "Facebook" },
  { hosts: ["vk.com"], path: "/away.php", param: "to", name: "VK" },
  { hosts: ["duckduckgo.com"], path: "/l/", param: "uddg", name: "DuckDuckGo" },
  { hosts: ["www.youtube.com", "youtube.com"], path: "/redirect", param: "q", name: "YouTube" },
  { hosts: ["www.linkedin.com", "linkedin.com"], path: "/redir/redirect", param: "url", name: "LinkedIn" },
  { hosts: ["slack-redir.net"], path: "/link", param: "url", name: "Slack" },
];

// The destination of a listed redirect, or null when the address isn't one or its target is missing or ambiguous.
export function unwrapRedirect(url) {
  const host = hostOf(url);
  const known = REDIRECTORS.find(({ hosts, path }) => hosts.includes(host) && url.pathname === path);
  if (!known || url.username || url.password || url.port) return null;
  const values = url.searchParams.getAll(known.param);
  const destination = values.length === 1 ? webUrl(values[0]) : null;
  return destination ? { url: destination, name: known.name, host } : null;
}

// The first complete web address carried in a link's query string ("?next=https://…"), once or twice encoded.
export function carriedAddress(url) {
  for (const value of url.searchParams.values()) {
    const carried = webUrl(value) ?? (/^https?%3a/iu.test(value) ? decoded(value) : null);
    if (carried) return carried;
  }
  return null;
}

// The one destination a Direct Mail tracking address carries; two would leave the real one open.
function directMail(url) {
  const values = url.searchParams.getAll("url");
  return url.pathname === DIRECT_MAIL_PATH && values.length === 1 ? webUrl(values[0]) : null;
}

export function unwrapTracker(url) {
  const host = hostOf(url);
  const under = (suffix) => host === suffix || host.endsWith("." + suffix);
  if (under("awstrack.me")) return ses(url);
  if (under("safelinks.protection.outlook.com")) return webUrl(url.searchParams.get("url"));
  if (under("urldefense.proofpoint.com") || under("urldefense.com")) return proofpoint(url);
  if (DIRECT_MAIL_HOSTS.some(under)) return directMail(url);
  if (under("linkprotect.cudasvc.com")) return webUrl(url.searchParams.get("a"));
  // Cisco puts the encoded original after a token: /<token>/<encoded URL>.
  if (under("secure-web.cisco.com")) return decoded(url.pathname.split("/").slice(2).join("/"));
  return null;
}
