// The release checklist exists, stays in step with the manifest and the docs, and gates packaging.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { releaseReady } from "../scripts/release-check.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const checklist = await read("../docs/release-checklist.md");
const policy = await read("../docs/privacy-policy.md");
const manifest = JSON.parse(await read("../extension/manifest.json"));
const packageScript = await read("../scripts/package.mjs");

test("the gate passes only when every box is ticked and the current version is named as checked", () => {
  const ticked = "- [x] one\n- [x] two\n\nChecked for version: 1.2.3\n";
  assert.deepEqual(releaseReady(ticked, "1.2.3"), { ok: true, problems: [] });
  assert.equal(releaseReady(ticked, "1.2.4").ok, false, "an older version's ticks do not carry over");
  assert.equal(releaseReady(ticked.replace("[x] two", "[ ] two"), "1.2.3").ok, false);
  assert.equal(releaseReady("- [x] one\n", "1.2.3").ok, false, "no version line");
  assert.match(
    releaseReady(ticked.replace("[x] two", "[ ] two"), "1.2.3").problems[0],
    /1 unticked item, first: - \[ \] two/u,
  );
});

test("packaging runs the gate before building", () => {
  assert.ok(packageScript.indexOf("checkRelease(root)") > 0);
  assert.ok(
    packageScript.indexOf("checkRelease(root)") < packageScript.indexOf('execFileSync("npm", ["run", "build"]'),
  );
});

test("the checklist has a ticked-or-not box for every part the roadmap names", () => {
  for (const heading of [
    "## 1. Version",
    "## 2. Build and tests",
    "## 3. Live Gmail",
    "## 4. Privacy policy",
    "## 5. Store data-use declarations",
    "## 6. Permission justifications",
    "## 7. Screenshots",
    "## 8. Package",
  ]) {
    assert.ok(checklist.includes(heading), heading);
  }
  assert.match(checklist, /^Checked for version: .+$/mu);
});

test("each permission and optional host has its justification line", () => {
  for (const permission of manifest.permissions)
    assert.match(checklist, new RegExp("- \\[[ x]\\] `" + permission + "`: "), permission);
  for (const host of manifest.optional_host_permissions) {
    assert.ok(
      checklist.includes("- [ ] `" + host + "` (optional): ") ||
        checklist.includes("- [x] `" + host + "` (optional): "),
      host,
    );
  }
});

test("connect-src lists exactly the scheme sources https: and http:, and the checklist explains them", () => {
  const connect = manifest.content_security_policy.extension_pages
    .split(";")
    .map((part) => part.trim().split(/\s+/u))
    .find(([name]) => name === "connect-src")
    .slice(1);
  assert.deepEqual(connect, ["https:", "http:"]);
  assert.match(checklist, /`connect-src https: http:`/u);
});

test("the checklists in docs/ are linked, not copied, and their anchors exist", async () => {
  const anchor = (heading) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N} -]/gu, "")
      .trim()
      .replaceAll(" ", "-");
  const anchorsOf = (text) =>
    new Set(
      text
        .split("\n")
        .filter((line) => /^#{1,3} /u.test(line))
        .map((line) => anchor(line.replace(/^#+ /u, ""))),
    );
  const links = [...checklist.matchAll(/\]\(([\w-]+\.md)#([^)]+)\)/gu)].map(([, file, target]) => ({ file, target }));
  assert.ok(links.some(({ target }) => target === "live-gmail-smoke-checklist"));
  for (const { file, target } of links) {
    const anchors = anchorsOf(await read("../docs/" + file));
    assert.ok(anchors.has(target), file + "#" + target);
  }
  assert.ok(!checklist.includes("Load the build to be released, refresh Gmail"), "the smoke steps are not copied");
});

test("the checklist links the policy page and its public address instead of holding a copy", () => {
  assert.ok(checklist.includes("(privacy-policy.md)"), "no link to the policy page");
  assert.ok(
    checklist.includes("https://github.com/HamzaAlwan/phishing-check-for-gmail/blob/main/docs/privacy-policy.md"),
    "no public address",
  );
  assert.ok(!checklist.includes("Limited Use"), "the policy text is copied into the checklist");
});

test("the policy page names what the code stores", () => {
  for (const fact of [
    "Chrome Sync",
    "encrypted",
    "at most 40",
    "at most 2,000",
    "[redacted]",
    "20,000 characters",
    "Limited Use",
  ]) {
    assert.ok(policy.includes(fact), fact);
  }
});

test("the policy page and the store answers name the Local model and Own server routes", () => {
  for (const fact of ["Local model", "Own server", "plain http", "this computer"])
    assert.ok(policy.includes(fact), `the policy text does not say "${fact}"`);
  const answers = /## 5\.([\s\S]*?)## 6\./u.exec(checklist)?.[1] ?? "";
  assert.ok(answers.includes("Own server"), "the data-use answers do not name Own server");
});
