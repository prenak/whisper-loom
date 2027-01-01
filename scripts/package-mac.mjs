import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FuseV1Options, FuseVersion, flipFuses } from "@electron/fuses";
import { packager } from "@electron/packager";

const rootDir = path.resolve(import.meta.dirname, "..");
const outDir = path.join(rootDir, "release");
const iconPath = path.join(rootDir, "build/icon.icns");
const helperPath = path.join(rootDir, "native/macos-helper/whisper-loom-helper");
const distDir = path.join(rootDir, "dist");

if (!fs.existsSync(iconPath)) {
  throw new Error(`Missing icon at ${iconPath}. Run pnpm run build:icon first.`);
}
if (!fs.existsSync(helperPath)) {
  throw new Error(`Missing helper binary at ${helperPath}. Run pnpm run build:helper first.`);
}
if (!fs.existsSync(distDir)) {
  throw new Error(`Missing dist at ${distDir}. Run pnpm run build first.`);
}

// Stage a minimal, dereferenced app directory (avoids pnpm symlink issues with @electron/packager)
const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), "whisper-loom-stage-"));
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const minimalPkg = {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    main: pkg.main,
    dependencies: pkg.dependencies,
  };
  fs.writeFileSync(path.join(stageDir, "package.json"), JSON.stringify(minimalPkg, null, 2));
  fs.cpSync(distDir, path.join(stageDir, "dist"), { recursive: true });

  // Copy runtime dependencies (dereference pnpm symlinks)
  fs.mkdirSync(path.join(stageDir, "node_modules"), { recursive: true });
  for (const dep of Object.keys(pkg.dependencies ?? {})) {
    const realDepPath = fs.realpathSync(path.join(rootDir, "node_modules", dep));
    fs.cpSync(realDepPath, path.join(stageDir, "node_modules", dep), { recursive: true });
  }

  const electronPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, "node_modules/electron/package.json"), "utf8"),
  );

  const appPaths = await packager({
    dir: stageDir,
    name: "Whisper Loom",
    platform: "darwin",
    arch: "arm64",
    electronVersion: electronPkg.version,
    out: outDir,
    overwrite: true,
    asar: true,
    prune: false,
    icon: iconPath,
    appBundleId: "com.whisperloom.app",
    appCategoryType: "public.app-category.productivity",
    extraResource: [helperPath],
    extendInfo: {
      NSMicrophoneUsageDescription:
        "Whisper Loom needs microphone access to record your voice while holding the Fn key.",
      NSAccessibilityUsageDescription:
        "Whisper Loom needs system control access to detect the Fn key globally and paste transcribed text at your cursor.",
      NSInputMonitoringUsageDescription:
        "Whisper Loom listens for the Fn key to start and stop push-to-talk dictation.",
    },
  });

  const appBundle = path.join(appPaths[0], "Whisper Loom.app");
  console.log("Packaged:", appBundle);

  // Only enable ASAR integrity validation if Info.plist includes the ElectronAsarIntegrity hash.
  const infoPlistPath = path.join(appBundle, "Contents/Info.plist");
  const infoPlist = fs.existsSync(infoPlistPath) ? fs.readFileSync(infoPlistPath, "utf8") : "";
  const hasAsarIntegrity = infoPlist.includes("ElectronAsarIntegrity");

  // Lock Electron security fuses before code signing
  await flipFuses(appBundle, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: hasAsarIntegrity,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });
  console.log(
    `Flipped Electron fuses (asarIntegrityValidation=${hasAsarIntegrity ? "on" : "skipped"})`,
  );

  // Ad-hoc sign the bundle so macOS TCC persists permissions across launches
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appBundle], { stdio: "inherit" });
  console.log("Ad-hoc signed:", appBundle);
} finally {
  fs.rmSync(stageDir, { recursive: true, force: true });
}
