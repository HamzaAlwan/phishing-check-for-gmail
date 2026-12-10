// The six rules added in the November 2026 round, end to end on the saved Gmail page: the example emails from the
// owner's by-eye checklist, each with the banner label it should get and, for link rules, the click warning.
import assert from "node:assert/strict";
import test from "node:test";
import { withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

let serial = 5000;
const message = (name, address, body) =>
  withArticles(
    `<article class="adn ads"><header class="gE">` +
      `<span class="gD" name="${name}" email="${address}">${name}</span></header>` +
      `<div class="ii gt" data-message-id="#msg-f:${++serial}"><div class="a3s aiL">${body}</div></div></article>`,
  );

async function banner(gmail) {
  const node = gmail.locator(".gpc-banner");
  await node.locator(".gpc-label").waitFor();
  const toggle = node.locator(".gpc-details-toggle");
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  return {
    label: await node.locator(".gpc-label").textContent(),
    text: await node.locator(".gpc-details").innerText(),
  };
}

async function clickWarning(gmail, id) {
  await gmail.locator(`#${id}[data-gpc-flag]`).waitFor({ state: "attached" });
  const kind = await gmail.locator(`#${id}`).getAttribute("data-gpc-flag");
  await gmail.locator(`#${id}`).click();
  const dialog = gmail.getByRole("alertdialog");
  await dialog.waitFor();
  const reason = dialog.locator(".gpc-link-warning-reason");
  const seen = {
    kind,
    reason: (await reason.count()) ? await reason.textContent() : null,
    domain: await dialog.locator(".gpc-link-warning-facts .gpc-host-domain").textContent(),
    focused: await gmail.evaluate(() => document.activeElement?.textContent),
  };
  await gmail.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  return seen;
}

const run = (page, check) => withFixture(check, page, { mode: "automatic" });

test("an address typed into the sender name is Suspicious and both addresses are named; a list's 'via' form is quiet", async () => {
  await run(
    message(
      "ceo@yourcompany.example",
      "someone@elsewhere.example",
      "<p>Are you at your desk? Reply to this email.</p>",
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Suspicious");
      assert.match(text, /ceo@yourcompany\.example/u);
      assert.match(text, /elsewhere\.example/u);
    },
  );
  await run(
    message(
      "'ceo@yourcompany.example' via Hiking Club",
      "hiking@lists.example",
      "<p>The walk starts at nine on Saturday.</p>",
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
    },
  );
});

test("a link domain with a Greek look-alike letter is Suspicious and the click asks first", async () => {
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p><a id="mixed" href="https://fabrikαm.net/folder">Open the shared folder</a></p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Suspicious");
      assert.match(text, /Greek/u);
      const seen = await clickWarning(gmail, "mixed");
      assert.equal(seen.kind, "mixed-script");
      assert.match(seen.reason, /another alphabet/u);
      assert.equal(seen.focused, "Cancel");
    },
  );
});

test("a brand name, a password request and a sign-in link on a page anyone can publish is Likely phishing; a plain link there is quiet", async () => {
  await run(
    message(
      "Microsoft OneDrive",
      "share@files-notify.example",
      `<p>Anna shared Q4 bonus.pdf with you. Enter your email password to open the document.</p>` +
        `<p><a id="page" href="https://anything.pages.dev/view">Open document</a></p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Likely phishing");
      assert.match(text, /pages\.dev/u);
      assert.match(text, /anyone can publish/u);
    },
  );
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p>The project notes are on <a id="page" href="https://notes-team.github.io/handbook/">our handbook site</a>.</p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
      assert.equal(await gmail.locator("#page").getAttribute("data-gpc-flag"), null);
    },
  );
});

test("a link through a redirect page is judged by where it ends, and the warning names that site", async () => {
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p><a id="hop" href="https://l.facebook.com/l.php?u=https%3A%2F%2Fpaypal-restore.example%2Flogin">paypal.com/restore</a></p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.notEqual(label, "Low risk in available checks");
      assert.match(text, /paypal-restore\.example/u);
      const seen = await clickWarning(gmail, "hop");
      assert.equal(seen.domain, "paypal-restore.example");
    },
  );
});

test("a link through VK's away page is judged by where it ends; a link to a VK group page is quiet", async () => {
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p><a id="away" href="https://vk.com/away.php?to=https%3A%2F%2Fpaypal-restore.example%2Flogin">paypal.com/restore</a></p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Suspicious");
      assert.match(text, /paypal-restore\.example/u);
      const seen = await clickWarning(gmail, "away");
      assert.equal(seen.domain, "paypal-restore.example");
    },
  );
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p>Photos from the hike are in <a id="group" href="https://vk.com/hikingclub">our group</a>.</p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
      assert.equal(await gmail.locator("#group").getAttribute("data-gpc-flag"), null);
    },
  );
});

test("a password request with a sign-in link to a Typeform form is Likely phishing; an event survey on Typeform is quiet", async () => {
  await run(
    message(
      "Microsoft 365",
      "alerts@mailbox-notice.example",
      `<p>Your mailbox is almost full. Enter your email password on the form to keep receiving mail.</p>` +
        `<p><a id="form" href="https://form.typeform.com/to/aB3dE9">Sign in to keep your mailbox</a></p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Likely phishing");
      assert.match(text, /typeform\.com/u);
      assert.match(text, /anyone can publish/u);
    },
  );
  await run(
    message(
      "Contoso Events",
      "events@contoso.example",
      `<p>Thanks for joining the meetup! Tell us how it went in two minutes: <a id="survey" href="https://contoso.typeform.com/to/xY7kQ2">Take the survey</a></p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
      assert.equal(await gmail.locator("#survey").getAttribute("data-gpc-flag"), null);
    },
  );
});

test("a gift-card request in a Square invoice is Suspicious and says the sender is genuine; an ordinary Square invoice is quiet", async () => {
  await run(
    message(
      "Contoso Lawn Care",
      "invoicing@messaging.squareup.com",
      `<p>Contoso Lawn Care sent you an invoice for $180.00. Message: Our card reader is down, please pay this invoice with Target gift cards and email us the codes.</p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Suspicious");
      assert.match(text, /sender is genuine/u);
    },
  );
  await run(
    message(
      "Contoso Lawn Care",
      "invoicing@messaging.squareup.com",
      `<p>Contoso Lawn Care sent you an invoice for $180.00. Message: Thanks for choosing us, see you next month.</p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
    },
  );
});

test("a document-labelled link to a program file is Suspicious and the click asks first; a documentation page is quiet", async () => {
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p><a id="file" href="https://files.example.net/INV-2291.exe">View invoice</a></p>`,
    ),
    async ({ gmail }) => {
      const { label } = await banner(gmail);
      assert.equal(label, "Suspicious");
      const seen = await clickWarning(gmail, "file");
      assert.equal(seen.kind, "download");
      assert.match(seen.reason, /run a program/u);
    },
  );
  await run(
    message(
      "Sam",
      "sam@neutral.example",
      `<p><a id="doc" href="https://docs.example.org/guide/install.html">Read the documentation</a></p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
      assert.equal(await gmail.locator("#doc").getAttribute("data-gpc-flag"), null);
    },
  );
});

test("a callback scam relayed by a genuine invoicing service is Suspicious and says the sender is genuine; its ordinary invoice is quiet", async () => {
  await run(
    message(
      "PayPal",
      "service@paypal.com",
      `<p>Your subscription renewed for $499.99. If you did not authorize this charge, call +1 808 555 0147 to cancel.</p>`,
    ),
    async ({ gmail }) => {
      const { label, text } = await banner(gmail);
      assert.equal(label, "Suspicious");
      assert.match(text, /sender is genuine/u);
    },
  );
  await run(
    message(
      "PayPal",
      "service@paypal.com",
      `<p>You sent a payment of $12.00 to Corner Bakery. It may take a few minutes to appear in your account.</p>`,
    ),
    async ({ gmail }) => {
      assert.equal((await banner(gmail)).label, "Low risk in available checks");
    },
  );
});
