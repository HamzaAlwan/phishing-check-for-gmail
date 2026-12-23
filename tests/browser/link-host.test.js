// The click warning and the tooltip single out the real site (the registrable domain) and say who is asking.
import assert from "node:assert/strict";
import test from "node:test";
import { withArticles } from "./contrast.js";
import { withFixture } from "./harness.js";

const LONG = "secure-login.account-verification.customer-support-portal.billing.different-domain-name.example";
const links = [
  [
    "long",
    `https://${LONG}/login`,
    "paypal.com",
    "secure-login.account-verification.customer-support-portal.billing.",
    "different-domain-name.example",
  ],
  ["brand", "https://paypal.com.account-verify.example/login", "paypal.com", "paypal.com.", "account-verify.example"],
  ["idn", "https://login.пример.example/start", "bank.example", "login.", "xn--e1afmkfd.example"],
  ["ip", "http://192.0.2.10/invoice", "View the invoice", "", "192.0.2.10"],
];
const page = withArticles(
  `<article class="adn ads"><header class="gE"><span class="gD" name="Sam" email="sam@neutral.example">Sam</span></header>` +
    `<div class="ii gt" data-message-id="#msg-f:4001"><div class="a3s aiL">` +
    links.map(([id, href, text]) => `<p><a id="${id}" href="${href}">${text}</a></p>`).join("") +
    "</div></div></article>",
);

for (const width of [1280, 360]) {
  test(`the warning shows the prefix quietly and the registrable domain unbroken and strong (${width}px)`, async (t) => {
    await withFixture(
      async ({ gmail }) => {
        await gmail.setViewportSize({ width, height: 800 });
        for (const [id, , , prefix, domain] of links) {
          await gmail.locator(`#${id}[data-gpc-flag]`).waitFor({ state: "attached" });
          await gmail.locator(`#${id}`).click();
          const dialog = gmail.getByRole("alertdialog");
          await dialog.waitFor();
          const state = await dialog.evaluate((node) => {
            const host = node.querySelector(".gpc-link-warning-facts .gpc-host");
            const main = host.querySelector(".gpc-host-domain");
            const quiet = host.querySelector(".gpc-host-prefix");
            const style = getComputedStyle(main);
            const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.45;
            return {
              prefix: quiet?.textContent ?? "",
              domain: main.textContent,
              weight: style.fontWeight,
              wrap: style.whiteSpace,
              lines: main.getClientRects().length,
              tall: main.getBoundingClientRect().height <= lineHeight * 1.5,
              mainColor: style.color,
              quietColor: quiet ? getComputedStyle(quiet).color : null,
              mainSize: parseFloat(style.fontSize),
              quietSize: quiet ? parseFloat(getComputedStyle(quiet).fontSize) : null,
              overflow: node.scrollWidth - node.clientWidth,
              source: node.querySelector(".gpc-link-warning-source")?.textContent,
              reason: node.querySelector(".gpc-link-warning-reason")?.textContent ?? null,
              kind: document.getElementById(node.getAttribute("aria-describedby").split(" ")[0]) !== null,
            };
          });
          t.diagnostic(JSON.stringify({ id, ...state }));
          assert.equal(state.prefix, prefix, id);
          assert.equal(state.domain, domain, id);
          assert.equal(state.weight, "600");
          assert.equal(state.wrap, "nowrap");
          assert.equal(state.lines, 1, `${id}: the registrable domain never breaks`);
          assert.ok(state.tall, `${id}: one line tall`);
          assert.ok(state.overflow <= 0, `${id}: no horizontal overflow`);
          if (prefix) {
            assert.notEqual(state.mainColor, state.quietColor, "the prefix is quieter than the domain");
            assert.ok(state.mainSize > state.quietSize, "the domain is a size up");
          }
          assert.equal(state.source, "Phishing Check");
          assert.ok(state.kind, "the dialog's description points at real content");
          const kind = await gmail.locator(`#${id}`).getAttribute("data-gpc-flag");
          if (kind === "mismatch") assert.equal(state.reason, null, `${id}: a plain mismatch has no repeated sentence`);
          else assert.ok(state.reason, `${id}: a ${kind} warning keeps its reason`);
          await gmail.keyboard.press("Escape");
          await dialog.waitFor({ state: "detached" });
        }
      },
      page,
      { mode: "automatic" },
    );
  });
}

test("the tooltip uses the same split", async () => {
  await withFixture(
    async ({ gmail }) => {
      await gmail.locator("#brand[data-gpc-flag]").waitFor({ state: "attached" });
      await gmail.locator("#brand").hover();
      const tip = gmail.locator(".gpc-link-tip");
      await tip.waitFor();
      assert.equal(await tip.textContent(), "Goes to paypal.com.account-verify.example");
      assert.equal(await tip.locator(".gpc-host-domain").textContent(), "account-verify.example");
      assert.equal(await tip.locator(".gpc-host-prefix").textContent(), "paypal.com.");
    },
    page,
    { mode: "automatic" },
  );
});

// Chrome's URL parser decides whether a host such as xn--0.com reaches the brand check at all.
const PUNYCODE = ["xn--0.com", "xn--a-b.com", "xn--99999999999.com"];
const punycodePage = withArticles(
  `<article class="adn ads"><header class="gE"><span class="gD" name="Sam" email="sam@xn--0.com">Sam</span></header>` +
    `<div class="ii gt" data-message-id="#msg-f:4002"><div class="a3s aiL">` +
    PUNYCODE.map((host, index) => `<p><a id="p${index}" href="https://${host}/">click</a></p>`).join("") +
    "</div></div></article>",
);

test("a message with invalid punycode hosts still gets a verdict", async (t) => {
  await withFixture(
    async ({ gmail }) => {
      const parsed = await gmail.evaluate((hosts) => {
        return hosts.map((host) => {
          try {
            return { host, accepted: true, hostname: new URL(`https://${host}/`).hostname };
          } catch (error) {
            return { host, accepted: false, error: String(error) };
          }
        });
      }, PUNYCODE);
      t.diagnostic("Chrome new URL(): " + JSON.stringify(parsed));
      const label = gmail.locator(".gpc-banner .gpc-label");
      await label.waitFor({ state: "attached" });
      // "Not checked" is the label of a banner whose check never produced a result (the check threw).
      const settled = await gmail
        .waitForFunction(
          () => document.querySelector(".gpc-banner .gpc-label")?.textContent.trim() !== "Not checked",
          null,
          { timeout: 5000 },
        )
        .then(
          () => true,
          () => false,
        );
      const text = (await label.textContent()).trim();
      t.diagnostic("Banner label: " + JSON.stringify(text));
      assert.ok(settled, `the banner shows a verdict, not ${JSON.stringify(text)}`);
    },
    punycodePage,
    { mode: "automatic" },
  );
});
