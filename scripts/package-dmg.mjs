import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
const version = pkg.version;

const appBundle = path.join(rootDir, "release/Whisper Loom-darwin-arm64/Whisper Loom.app");
if (!fs.existsSync(appBundle)) {
  throw new Error(`Missing app bundle at ${appBundle}. Run pnpm run package:mac first.`);
}

const artifactsDir = path.join(rootDir, "release/artifacts");
fs.rmSync(artifactsDir, { recursive: true, force: true });
fs.mkdirSync(artifactsDir, { recursive: true });

const dmgName = `Whisper-Loom-${version}-arm64.dmg`;
const zipName = `Whisper-Loom-${version}-arm64.zip`;
const dmgPath = path.join(artifactsDir, dmgName);
const zipPath = path.join(artifactsDir, zipName);
const checksumPath = path.join(artifactsDir, "SHA256SUMS.txt");

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

// Stage the app bundle with ditto so macOS Framework symlinks & _CodeSignature remain intact
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "whisper-loom-dmg-"));
try {
  execFileSync("ditto", [appBundle, path.join(stageDir, "Whisper Loom.app")], { stdio: "inherit" });
  fs.symlinkSync("/Applications", path.join(stageDir, "Applications"));

  console.log(`Creating DMG: ${dmgName}`);
  execFileSync(
    "hdiutil",
    ["create", "-volname", "Whisper Loom", "-srcfolder", stageDir, "-ov", "-format", "UDZO", dmgPath],
    { stdio: "inherit" },
  );

  console.log(`Creating ZIP: ${zipName}`);
  execFileSync("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", appBundle, zipPath], {
    stdio: "inherit",
  });

  const lines = [
    `${sha256File(dmgPath)}  ${dmgName}`,
    `${sha256File(zipPath)}  ${zipName}`,
    "",
  ];
  fs.writeFileSync(checksumPath, lines.join("\n"), "utf8");
  console.log(`Wrote checksums: ${checksumPath}`);
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
