// Release gate: a version may be packaged only when docs/release-checklist.md has every box ticked
// and names that version on its "Checked for version:" line. Run with `npm run check:release`; `npm run package`
// runs the same check first.
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

export const CHECKLIST = "docs/release-checklist.md";

export function releaseReady(checklist, version) {
  const problems = [];
  const open = checklist.split("\n").filter((line) => /^\s*- \[ \]/u.test(line));
  if (open.length)
    problems.push(`${open.length} unticked item${open.length === 1 ? "" : "s"}, first: ${open[0].trim()}`);
  const checked = /^Checked for version: (.+)$/mu.exec(checklist)?.[1].trim();
  if (checked !== version)
    problems.push(`the checklist names ${checked ? `"${checked}"` : "no version"} as checked, not ${version}`);
  return { ok: problems.length === 0, problems };
}

export function checkRelease(root) {
  const version = JSON.parse(readFileSync(root + "extension/manifest.json", "utf8")).version;
  return { version, ...releaseReady(readFileSync(root + CHECKLIST, "utf8"), version) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { version, ok, problems } = checkRelease(fileURLToPath(new URL("..", import.meta.url)));
  if (!ok) {
    console.error(`Version ${version} is not ready for release (${CHECKLIST}):\n- ` + problems.join("\n- "));
    process.exit(1);
  }
  console.log(`Release checklist complete for ${version}.`);
}
