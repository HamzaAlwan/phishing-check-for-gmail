import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CHECKLIST, checkRelease } from "./release-check.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(root + path, "utf8"));
const manifestVersion = readJson("extension/manifest.json").version;
const packageVersion = readJson("package.json").version;

if (manifestVersion !== packageVersion) {
  console.error(`Version mismatch: manifest ${manifestVersion}, package.json ${packageVersion}`);
  process.exit(1);
}

const release = checkRelease(root);
if (!release.ok) {
  console.error(
    `Version ${packageVersion} is not ready for release (${CHECKLIST}):\n- ` + release.problems.join("\n- "),
  );
  process.exit(1);
}

execFileSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });

const releaseDir = root + "release";
const zip = `${releaseDir}/phishing-check-for-gmail-${packageVersion}.zip`;
mkdirSync(releaseDir, { recursive: true });
rmSync(zip, { force: true });

try {
  execFileSync("zip", ["-r", "-X", "-q", zip, ".", "-x", "*.DS_Store"], { cwd: root + "extension", stdio: "inherit" });
} catch (error) {
  if (error.code === "ENOENT") {
    console.error("The zip command was not found. Install zip and run again.");
  } else {
    console.error("zip failed: " + error.message);
  }
  process.exit(1);
}

console.log(`${zip} (${statSync(zip).size} bytes)`);
