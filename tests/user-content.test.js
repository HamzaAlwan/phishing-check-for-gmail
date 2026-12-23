import assert from "node:assert/strict";
import test from "node:test";
import { analyzeMessage } from "../src/detection/analyze.js";
import { linkWarning } from "../src/detection/click-risk.js";
import { userContentPage } from "../src/detection/platforms.js";

const run = (name, address, text, links) => analyzeMessage({ sender: { name, address }, links, text, attachments: [] });
const find = (result, code) => result.findings.find((finding) => finding.code === code);
const page = (href) => userContentPage(new URL(href));

test("subdomains of shared hosting platforms and listed form and site builders are user-made pages", () => {
  for (const [href, name] of [
    ["https://q4-bonus.pages.dev/view", "pages.dev"],
    ["https://acme-login.web.app/", "web.app"],
    ["https://x.github.io/docs", "github.io"],
    ["https://x.netlify.app", "netlify.app"],
    ["https://x.s3.amazonaws.com/a.html", "s3.amazonaws.com"],
    ["https://docs.google.com/forms/d/e/abc/viewform", "Google Forms"],
    ["https://forms.gle/AbC123", "Google Forms"],
    ["https://sites.google.com/view/hr-portal", "Google Sites"],
    ["https://forms.office.com/r/AbC123", "Microsoft Forms"],
    ["https://form.jotform.com/231234567890", "Jotform"],
  ]) {
    assert.equal(page(href)?.name, name, href);
  }
});

test("ordinary sites, Google Docs editing pages and company sign-in portals are not user-made pages", () => {
  for (const href of [
    "https://www.google.com/search?q=x",
    "https://docs.google.com/document/d/abc/edit",
    "https://northwind.example/forms/",
    "https://mycompany.awsapps.com/start",
    "https://www.office.com/",
    "https://github.com/example/repo",
  ]) {
    assert.equal(page(href), null, href);
  }
});

test("a user-made page alone adds no points", () => {
  const result = run(
    "Project News",
    "news@contoso.example",
    "This month we shipped dark mode. Read the release notes on our project page.",
    [{ text: "Release notes", href: "https://contoso-project.github.io/notes/2026-11" }],
  );
  const finding = find(result, "link-user-content");
  assert.equal(finding?.points, 0);
  assert.match(finding.details[0], /anyone can publish/u);
  assert.equal(result.score, 0);
  assert.equal(find(result, "combo-user-content-lure"), undefined);
});

test("a user-made page on the sender's own platform address is not marked", () => {
  const result = run("Docs", "builds@contoso-docs.pages.dev", "The docs were rebuilt.", [
    { text: "Open docs", href: "https://contoso-docs.pages.dev/" },
  ]);
  assert.equal(find(result, "link-user-content"), undefined);
});

test("one partner (a sign-in cue on the page link) adds 12; that alone stays unflagged at High", () => {
  const result = run("Contoso Dashboard", "hello@contoso.example", "Your weekly report is ready.", [
    { text: "Log in to view it", href: "https://contoso-dash.vercel.app/report" },
  ]);
  assert.equal(find(result, "combo-user-content-lure")?.points, 12);
  assert.equal(
    analyzeMessage(
      {
        sender: { name: "Contoso Dashboard", address: "hello@contoso.example" },
        text: "Your weekly report is ready.",
        attachments: [],
        links: [{ text: "Log in to view it", href: "https://contoso-dash.vercel.app/report" }],
      },
      { sensitivity: "high" },
    ).label,
    "Safe",
  );
});

test("a brand claim and a credential request with a page on a free host reach Likely phishing in combination", () => {
  const result = run(
    "Microsoft OneDrive",
    "share@onedrive-files.example",
    'Anna shared "Q4 bonus.pdf" with you. Enter your email password to open the document.',
    [{ text: "Open document", href: "https://q4-bonus-share.pages.dev/view" }],
  );
  assert.equal(find(result, "combo-user-content-lure")?.points, 25);
  assert.equal(result.label, "Likely phishing");
});

test("a user-made page never interrupts a click on its own", () => {
  const link = { text: "Open document", href: "https://q4-bonus-share.pages.dev/view" };
  const result = run(
    "Microsoft OneDrive",
    "share@onedrive-files.example",
    "Enter your email password to open the document.",
    [link],
  );
  assert.equal(linkWarning(link, result, { senderAddress: "share@onedrive-files.example" }), null);
});

test("Typeform forms on form.typeform.com and on an account's own typeform.com subdomain are user-made pages", () => {
  for (const href of [
    "https://form.typeform.com/to/u6nXL7",
    "https://jonathan.typeform.com/to/zvlr4L",
    "https://acme-hr.typeform.com/to/leadgen?utm_source=mail",
  ]) {
    assert.equal(page(href)?.name, "Typeform", href);
  }
});

test("Typeform's own pages are not user-made pages", () => {
  for (const href of [
    "https://www.typeform.com/",
    "https://www.typeform.com/to/",
    "https://typeform.com/to/abc",
    "https://admin.typeform.com/login",
    "https://help.typeform.com/hc/en-us/articles/360029251372",
    "https://www.typeform.com/developers/",
    "https://form.typeform.com/",
    "https://api.typeform.com/forms/abc",
    "https://typeform.com.evil.example/to/abc",
    "https://x.typeform.example/to/abc",
  ]) {
    assert.equal(page(href), null, href);
  }
});

test("Canva's published sites (my.canva.site, canva.link) are already user-made pages; canva.com is not", () => {
  assert.equal(page("https://q4-payroll.my.canva.site/")?.name, "my.canva.site");
  assert.equal(page("https://acme-links.canva.link/")?.name, "canva.link");
  assert.equal(page("https://www.canva.com/design/abc/view"), null);
});

test("a credential lure on a Typeform form adds the combination; an ordinary Typeform survey stays Safe", () => {
  const lure = run(
    "Mail Administrator",
    "admin@mailbox-quota.example",
    "Your mailbox has exceeded its storage limit. Confirm your email password in the form below to avoid deactivation.",
    [{ text: "Upgrade mailbox", href: "https://form.typeform.com/to/Xy12Ab" }],
  );
  assert.ok(find(lure, "combo-user-content-lure"));
  assert.notEqual(lure.label, "Safe");
  const survey = run(
    "Fabrikam Events",
    "events@fabrikam.example",
    "Thanks for coming. Tell us how we did in a two-minute survey.",
    [{ text: "Take the survey", href: "https://fabrikam.typeform.com/to/Ev3nt5" }],
  );
  assert.equal(find(survey, "link-user-content")?.points, 0);
  assert.equal(survey.score, 0);
  assert.equal(survey.label, "Safe");
});
