<p align="center">
  <img src="build/icon.png" alt="Whisper Loom icon" width="108" height="108" />
</p>

<h1 align="center">Whisper Loom</h1>

<p align="center">
  Fast, local-first push-to-talk dictation for macOS.<br />
  Hold <strong>Fn</strong> to speak, release to transcribe, polish, and paste right at your cursor.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-b4f24c?style=flat-square&labelColor=132116" /></a>
  <img alt="Platform: macOS Apple Silicon" src="https://img.shields.io/badge/macOS-Apple%20Silicon-b4f24c?style=flat-square&labelColor=132116" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-b4f24c?style=flat-square&labelColor=132116" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-42-b4f24c?style=flat-square&labelColor=132116" />
  <a href="https://github.com/prenak/whisper-loom/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/prenak/whisper-loom/actions/workflows/ci.yml/badge.svg" /></a>
</p>

---

## Why Whisper Loom?

Whisper Loom stays out of your way until you need it. A ~18 KB native Swift helper handles global `Fn` detection, low-latency microphone capture, and clipboard-preserving pasting, while a clean Electron + TypeScript menu bar app gives you instant control over local or cloud AI models.

### Highlights

- **Global Push-to-Talk (`Fn`):** Hold `Fn` in any macOS app to record; release to paste cleanly while preserving your previous clipboard. Press `Esc` to cancel at any stage.
- **Shortcut Safe:** Accidental short taps (`< 200 ms`) and macOS combos like `Fn + Delete` or `Fn + Arrows` pass through untouched.
- **Two Pluggable AI Backends:** Switch instantly between **Local (oMLX / OpenAI-compatible)** for private offline dictation and **OpenRouter** for fast cloud transcription with live model discovery.
- **Multi-Language & AI Cleanup:** Choose **Auto-detect** or pin a specific language, pick a cleanup style preset (*Faithful Clean*, *Concise*, *Professional*, or *Custom*), and automatically fall back to raw text on timeout or error.
- **Modern Two-Pane macOS UI:** Includes a live **Try Dictation** playground, draft-aware connection testing, custom model IDs, Launch at Login, searchable 50-item history with **Raw vs. Polished** comparison, and auto-polling permission checks.
- **Smooth Floating Pill:** Non-focusable frosted capsule with a live recording timer and fluid 9-bar audio waveform.

---

## Privacy & Security

- **Zero Telemetry:** No analytics, tracking, or background reporting.
- **Ephemeral Audio:** Microphone audio is captured only while `Fn` is held and temporary WAV files are deleted immediately after transcription completes or is cancelled.
- **Encrypted Secrets:** API keys saved in the UI are encrypted in macOS Keychain via Electron `safeStorage`.
- **Hardened App Bundles:** Renderer windows run sandboxed with context isolation, and packaged macOS builds flip Electron security fuses before signing.

See [SECURITY.md](SECURITY.md) and [docs/architecture.md](docs/architecture.md) for details.

---

## Download & Install (No Coding Required)

You do **not** need Node.js, pnpm, Git, or Xcode to use Whisper Loom.

1. **Download** the latest macOS installer (`Whisper-Loom-*-arm64.dmg`) from [GitHub Releases](https://github.com/prenak/whisper-loom/releases/latest) (requires **Apple Silicon Mac**: M1, M2, M3, M4, or newer).
2. **Install:** Open the `.dmg` and drag **Whisper Loom** into your **Applications** folder.
3. **First Launch (macOS Gatekeeper):** Because Whisper Loom is free, open-source, and ad-hoc signed (not notarized with a paid Apple Developer ID), macOS will show *"Apple could not verify “Whisper Loom” is free of malware"* the first time you open it. You only need to allow it once:
   - Click **Done** *(do **not** click **Move to Bin**)*.
   - Open **System Settings → Privacy & Security**.
   - Scroll down to the **Security** section and click **Open Anyway** next to **Whisper Loom** → confirm with Touch ID / password → click **Open**.
   - If macOS instead says *"Whisper Loom is damaged and can't be opened"* (or if you prefer Terminal), run:
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Whisper Loom.app"
     ```
     Then open **Whisper Loom** again from **Applications**.
4. **Quick AI Setup (2 minutes):**
   - **Easiest option (Cloud — OpenRouter):** Create an API key at [openrouter.ai/keys](https://openrouter.ai/keys), open **Whisper Loom → Providers → OpenRouter**, paste your key, click **Save Key**, and you're ready to dictate.
   - **Offline option (Local — oMLX):** If you run [oMLX](https://omlx.ai) locally, choose **Local · oMLX** in **Providers**.

---

## Requirements (Building from Source)

- **macOS** on Apple Silicon (`arm64`)
- **Node.js** 22+ and **pnpm**
- **Xcode Command Line Tools** (`swiftc` for compiling the native helper and icon)
- Either a local **oMLX** / OpenAI-compatible server or an **OpenRouter** API key

---

## Build from Source (For Developers)

### 1. Clone & Install

```bash
git clone https://github.com/prenak/whisper-loom.git
cd whisper-loom
pnpm install
```

### 2. Package as a macOS App (Recommended)

Packaging builds a standalone `.app` bundle so macOS permissions are granted directly to **Whisper Loom** instead of your Terminal:

```bash
pnpm run package:mac
rm -rf "/Applications/Whisper Loom.app" && cp -R "release/Whisper Loom-darwin-arm64/Whisper Loom.app" /Applications/
open "/Applications/Whisper Loom.app"
```

To also build a distributable `.dmg`, `.zip`, and `SHA256SUMS.txt` under `release/artifacts/`:

```bash
pnpm run package:release
```

### Or Run in Development Mode

```bash
cp .env.example .env   # optional: pre-fill OMLX_API_KEY / OPENROUTER_API_KEY
pnpm dev
```

---

## macOS Permissions

Click the waveform icon in your menu bar → **Open Whisper Loom...** → **Permissions**. Status refreshes automatically while the window is open:

1. **System Control / Accessibility** (for global `Fn` key detection & auto-paste):
   - **macOS 27+:** *System Settings → Privacy & Security → System & App Protection Override* → enable **Whisper Loom**.
   - **macOS 15–26:** *System Settings → Privacy & Security → Accessibility* → enable **Whisper Loom**.
2. **Microphone:** Click **Grant** and choose **Allow** (or enable under *Privacy & Security → Microphone*).
3. **Disable Emoji Popup:** In *System Settings → Keyboard*, set **"Press 🌐 key to"** to **Do Nothing**.

Once both badges show **Granted**, jump to **Overview** and test push-to-talk right inside the **Try Dictation Here** box.

---

## AI Backends

Switch anytime from the menu bar, **Overview**, or **Providers**.

### Local — oMLX / OpenAI-Compatible (Private & Offline)

Runs completely on-device on Apple Silicon via [oMLX](https://omlx.ai) (`http://localhost:8000/v1`) or any compatible `/v1` server:

- **Speech-to-Text:** `POST /v1/audio/transcriptions` (multipart `file` upload, optional `language`)
  - Default model: `whisper-large-v3-asr-fp16`
- **AI Cleanup (optional):** `POST /v1/chat/completions`
  - Default model: `Qwen4-35B-A3B-oQ4e-mtp` (reasoning disabled for low latency)

An API key is required for oMLX; leave the field blank for keyless local servers.

### Cloud — OpenRouter (Fast & Accurate)

Uses [OpenRouter](https://openrouter.ai) (`https://openrouter.ai/api/v1`) with dedicated speech-to-text endpoints and live model discovery:

- **Speech-to-Text:** `POST /api/v1/audio/transcriptions` (JSON base64 `input_audio`)
  - Default model: `mistralai/voxtral-mini-transcribe-3-1`
  - Budget alternative: `openai/whisper-large-v3-turbo`
- **AI Cleanup (optional):** `POST /api/v1/chat/completions`
  - Default model: `google/gemini-2.5-flash-lite`

Create an API key at [openrouter.ai/keys](https://openrouter.ai/keys), paste it in **Providers → OpenRouter**, click **Test Connection**, and save.

---

## Architecture

Whisper Loom keeps the codebase small, modular, and easy to hack on. Read the full overview and state machine diagram in [docs/architecture.md](docs/architecture.md).

```text
native/macos-helper/main.swift   # CGEventTap (Fn/Esc) + AVAudioEngine + pasteboard helper
src/main/                        # Electron main process, helper bridge, orchestrator, providers
src/preload/index.ts             # Sandboxed contextBridge IPC surface
src/renderer/pill/               # Floating dictation capsule & smooth waveform
src/renderer/settings/           # Two-pane macOS UI (Overview, Providers, Dictation, History, Permissions)
src/shared/                      # Zod schemas, defaults, cleanup presets, IPC constants
scripts/                         # App icon generator & macOS packager with Electron fuses
tests/                           # Vitest unit tests
```

---

## Development Commands

```bash
pnpm run dev            # Build & launch Electron app locally
pnpm run build          # Compile Swift helper, Electron main/preload, and Vite renderer
pnpm run build:icon     # Regenerate build/icon.png and build/icon.icns
pnpm run package:mac    # Build, flip Electron fuses, and ad-hoc sign Whisper Loom.app
pnpm run package:dmg    # Create .dmg, .zip, and SHA256SUMS.txt in release/artifacts/
pnpm run package:release # Run package:mac followed by package:dmg
pnpm run typecheck      # Strict TypeScript check
pnpm run test           # Run Vitest unit tests
pnpm run check          # Run typecheck and unit tests together
```

---

## Troubleshooting

- **Holding `Fn` opens the Emoji picker:** Set *System Settings → Keyboard → Press 🌐 key to* → **Do Nothing**.
- **Nothing happens when holding `Fn`:** Check **Permissions** in Whisper Loom. If you rebuilt the `.app` bundle, toggle **Whisper Loom** off and back on in System Settings so macOS refreshes the code signature permission.
- **Local server connection fails:** Make sure your server URL includes `/v1` (for example `http://localhost:8000/v1`) and enter your Bearer key if oMLX requires authentication.
- **AI Cleanup falls back to raw text:** Check **History** and hover the `Raw (fallback)` badge to inspect the error message, or disable cleanup / switch to a faster model.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

## License

[MIT](LICENSE) © Whisper Loom Contributors
