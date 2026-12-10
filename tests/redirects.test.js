import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";
import { inspectLink } from "../src/detection/links.js";
import { defaultCatalog } from "../src/detection/catalog.js";
import { unwrapRedirect } from "../src/detection/trackers.js";

const run = (address, links, text = "Please have a look.", name = "Sender") =>
  analyzeMessage({ sender: { name, address }, links, text, attachments: [] });
const find = (result, code) => result.findings.find((finding) => finding.code === code);
const target = (href) => unwrapRedirect(new URL(href))?.url.href ?? null;

test("known redirect forms resolve to their destination", () => {
  assert.equal(
    target("https://l.facebook.com/l.php?u=https%3A%2F%2Fevil.example%2Flogin&h=AT0"),
    "https://evil.example/login",
  );
  assert.equal(target("https://lm.facebook.com/l.php?u=https%3A%2F%2Fevil.example%2F"), "https://evil.example/");
  assert.equal(
    target("https://www.youtube.com/redirect?event=video_description&q=https%3A%2F%2Fevil.example%2Fa&redir_token=x"),
    "https://evil.example/a",
  );
  assert.equal(
    target("https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fevil.example%2Fb&urlhash=abc"),
    "https://evil.example/b",
  );
  assert.equal(target("https://slack-redir.net/link?url=https%3A%2F%2Fevil.example%2Fc"), "https://evil.example/c");
});

test("other paths, missing or doubled targets and look-alike hosts are not unwrapped", () => {
  for (const href of [
    "https://www.facebook.com/events/123",
    "https://l.facebook.com/l.php",
    "https://www.youtube.com/watch?v=abc",
    "https://www.linkedin.com/redir/redirect?url=https%3A%2F%2Fa.example&url=https%3A%2F%2Fb.example",
    "https://l.facebook.com.evil.example/l.php?u=https%3A%2F%2Fevil.example",
    "https://slack-redir.net/link?url=javascript%3Aalert(1)",
  ]) {
    assert.equal(target(href), null, href);
  }
});

test("a link through a known redirector is judged by where it ends", () => {
  const link = {
    text: "paypal.com",
    href: "https://l.facebook.com/l.php?u=https%3A%2F%2Fpaypal-verify.example%2Flogin",
  };
  const info = inspectLink(link, defaultCatalog, {});
  assert.equal(info.destination.host, "paypal-verify.example");
  const result = run("alerts@account-notice.example", [link]);
  assert.ok(find(result, "link-domain-mismatch"));
  const warning = linkWarning(link, result, { senderAddress: "alerts@account-notice.example" });
  assert.equal(warning?.destination, "paypal-verify.example");
  assert.match(warning.reason, /Facebook’s redirect page \(l\.facebook\.com\)/u);
});

test("a link carrying a full address of another owner adds 5 and never interrupts a click", () => {
  const link = {
    text: "Read the report",
    href: "https://out.fabrikam.example/go?target=https%3A%2F%2Fcollect-login.example%2Fstart",
  };
  const result = run("news@contoso.example", [link]);
  const finding = find(result, "link-forwards");
  assert.equal(finding?.points, 5);
  assert.match(finding.details[0], /collect-login\.example/u);
  assert.equal(result.label, "Safe");
  assert.equal(run("news@contoso.example", [link]).score, 5);
  assert.equal(linkWarning(link, result, { senderAddress: "news@contoso.example" }), null);
});

test("a known redirector to another owner is marked as forwarding", () => {
  const result = run("news@contoso.example", [
    { text: "Watch", href: "https://www.youtube.com/redirect?q=https%3A%2F%2Fprize-claim.example%2F" },
  ]);
  assert.equal(find(result, "link-forwards")?.points, 5);
});

test("ordinary sign-in links with return addresses, share buttons and the sender's own redirects stay unflagged", () => {
  for (const [address, href] of [
    [
      "no-reply@accounts.google.com",
      "https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmail.google.com%2Fmail%2F",
    ],
    ["news@contoso.example", "https://login.contoso.example/signin?return_to=https%3A%2F%2Fapp.contoso.example%2Fhome"],
    ["news@contoso.example", "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fblog.contoso.example%2Fpost"],
    ["news@contoso.example", "https://twitter.com/intent/tweet?url=https%3A%2F%2Fcontoso.example%2Fpost"],
    ["news@contoso.example", "https://click.contoso.example/r?u=https%3A%2F%2Fwww.nytimes.com%2F2026%2Farticle.html"],
    [
      "news@contoso.example",
      "https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fcontoso.example%2Fpage&data=abc",
    ],
    ["news@contoso.example", "https://www.google.com/url?q=https://contoso.example/page&sa=D"],
    ["news@contoso.example", "https://shop.contoso.example/cart?next=%2Fcheckout"],
  ]) {
    const result = run(address, [{ text: "Continue", href }]);
    assert.equal(find(result, "link-forwards"), undefined, href);
    assert.equal(result.score, 0, href);
  }
});

test("Facebook's www redirect page, VK's away page and DuckDuckGo's result link resolve to their destination", () => {
  assert.equal(
    target("https://www.facebook.com/l.php?u=https%3A%2F%2Fevil.example%2Flogin&h=AT0abc&s=1"),
    "https://evil.example/login",
  );
  assert.equal(
    target("https://vk.com/away.php?to=https%3A%2F%2Fevil.example%2Fprize&cc_key="),
    "https://evil.example/prize",
  );
  assert.equal(
    target("https://duckduckgo.com/l/?uddg=https%3A%2F%2Fevil.example%2Fdownload&rut=abc123"),
    "https://evil.example/download",
  );
});

test("the same services' ordinary pages and other parameters are left alone", () => {
  for (const href of [
    "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fblog.example%2Fpost",
    "https://facebook.com/l.php?u=https%3A%2F%2Fevil.example",
    "https://m.facebook.com/l.php?u=https%3A%2F%2Fevil.example",
    "https://vk.com/away.php?u=https%3A%2F%2Fevil.example",
    "https://vk.com/club123?to=https%3A%2F%2Fevil.example",
    "https://m.vk.com/away.php?to=https%3A%2F%2Fevil.example",
    "https://duckduckgo.com/?q=https%3A%2F%2Fevil.example",
    "https://duckduckgo.com/l?uddg=https%3A%2F%2Fevil.example",
    "https://html.duckduckgo.com/l/?uddg=https%3A%2F%2Fevil.example",
    "https://duckduckgo.com/l/?rut=https%3A%2F%2Fevil.example",
    "https://vk.com.evil.example/away.php?to=https%3A%2F%2Fevil.example",
  ]) {
    assert.equal(target(href), null, href);
  }
});

test("a link through VK's away page to a look-alike is judged by where it ends; a VK post link stays quiet", () => {
  const link = { text: "paypal.com", href: "https://vk.com/away.php?to=https%3A%2F%2Fpaypal-verify.example%2Flogin" };
  const result = run("alerts@account-notice.example", [link]);
  assert.ok(find(result, "link-domain-mismatch"));
  assert.match(
    linkWarning(link, result, { senderAddress: "alerts@account-notice.example" })?.reason ?? "",
    /VK’s redirect page \(vk\.com\)/u,
  );
  const quiet = run("news@contoso.example", [{ text: "Our VK page", href: "https://vk.com/contoso" }]);
  assert.equal(quiet.score, 0);
});
