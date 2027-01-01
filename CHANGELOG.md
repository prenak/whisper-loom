# Changelog

All notable changes to Whisper Loom are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2027-01-01

### Added
- Native macOS installer packager (`scripts/package-dmg.mjs`, `pnpm run package:dmg`, `pnpm run package:release`) generating a drag-to-Applications `.dmg`, `.zip`, and `SHA256SUMS.txt` under `release/artifacts/`.
- Automated GitHub Actions release workflow (`.github/workflows/release.yml`) that builds, verifies code signatures, and attaches macOS release artifacts on `v*` tags.
- **Download & Install (No Coding Required)** section in `README.md` with `.dmg` instructions, first-launch macOS Gatekeeper guidance, and quick OpenRouter setup for non-developers.
- `.github/CODEOWNERS` requiring maintainer review approval on pull requests.

### Security & Dependencies
- Upgraded `electron` from `35.7.5` to `42.11.16` (resolving 20+ Chromium/Electron security advisories and certificate blocklist mitigation).
- Upgraded `zod` from `3.25.76` to `4.6.6` (resolving oversized collection validation DoS advisory).
- Upgraded `vitest` from `3.2.7` to `4.1.11` (resolving test-runner/mocker advisories).
- Updated `README.md` Electron badge to `Electron-42`.

## [0.1.0] - 2027-01-01

### Added
- Native macOS Swift helper (`CGEventTap`, `AVAudioEngine`, clipboard-preserving `Cmd+V` paste) with automatic restart on unexpected exit.
- Global push-to-talk dictation triggered by holding `Fn` (with `Esc` cancel, `< 200 ms` tap guard, and `Fn + key` combo passthrough).
- Support for two pluggable AI backends: **Local (oMLX / OpenAI-compatible)** and **Cloud (OpenRouter)** with draft-aware connection testing and live model discovery.
- Multi-language selector (including Auto-detect) and optional AI Cleanup with style presets (*Faithful Clean*, *Concise*, *Professional*, and *Custom*).
- Modern two-pane macOS Settings UI with **Overview** (including interactive dictation playground), **Providers**, **Dictation**, **History** (searchable 50-item log with Raw vs. Polished diff), and auto-polling **Permissions** checklist.
- Floating frosted dictation pill with live recording timer and smooth 9-bar audio waveform.
- Launch at Login toggle, custom model ID input, encrypted macOS Keychain API key storage (`safeStorage`), and menu bar *Copy Last Dictation* shortcut.
- Hardened macOS packaging with `@electron/fuses` and Electric Lime & Sunlit Yellow app icon.
- Open-source documentation, GitHub issue/PR templates, and macOS GitHub Actions CI workflow.
