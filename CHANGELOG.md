# Changelog

All notable changes to Whisper Loom are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
