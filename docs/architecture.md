# Architecture

Whisper Loom pairs a small native macOS Swift helper with a sandboxed Electron + TypeScript desktop app to deliver fast, low-overhead push-to-talk dictation.

## High-Level Components

1. **Native macOS Helper (`native/macos-helper/main.swift`)**
   - Listens for global `Fn` (Globe) key presses and releases via `CGEventTap` (`flagsChanged`).
   - Guards against accidental short taps (`< 200 ms`) and passes through normal macOS shortcuts like `Fn + Delete` or `Fn + Arrows`.
   - Captures microphone input via `AVAudioEngine` as a temporary 16 kHz mono 16-bit PCM WAV file and emits normalized RMS audio levels every ~50 ms.
   - Inserts transcribed text at the active cursor using clipboard-preserving `Cmd+V` (`NSPasteboard` + `CGEvent`), restoring the previous clipboard text after a short delay when enabled.
   - Communicates with Electron main exclusively over newline-delimited JSON on `stdio`.

2. **Electron Main Process (`src/main/`)**
   - **`helper-bridge.ts`**: Manages the Swift helper subprocess, JSON-lines parsing, permission queries, paste requests, and exponential-backoff auto-restart on unexpected exit.
   - **`orchestrator.ts`**: Owns the dictation lifecycle state machine, cancellation via `AbortController`, silence filtering, optional AI cleanup fallback, and guaranteed temp WAV file deletion.
   - **`settings-store.ts`**: Persists settings, encrypted API keys (macOS Keychain via Electron `safeStorage`), and up to 50 recent dictation history entries (`0600` file permissions).
   - **`providers/`**: Clean adapters for speech-to-text and optional LLM cleanup:
     - `omlx-stt.ts`: Multipart `POST /audio/transcriptions` with optional Bearer auth, `no_speech_prob` silence guard, and `/models` classification.
     - `openrouter-stt.ts`: JSON base64 `input_audio` `POST /audio/transcriptions`, cost capture (`usage.cost`), and live STT + chat model discovery.
     - `llm-cleanup.ts`: `POST /chat/completions` (`temperature: 0`) with timeout/error fallback to raw transcript, `<think>` block stripping, and best-effort local model warm-up.
   - **`tray.ts`**: Menu bar controller with live status label, quick *Copy Last Dictation*, backend switcher, AI cleanup toggle, and shortcut to open the app window.
   - **`windows.ts`**: Creates the non-focusable floating pill window (`showInactive`, `alwaysOnTop`, `visibleOnAllWorkspaces`) and the two-pane vibrancy Settings window.

3. **Sandboxed Preload & Renderer (`src/preload/`, `src/renderer/`)**
   - **`preload/index.ts`**: Exposes a typed `window.whisperLoom` API over `contextBridge` with `sandbox: true` and `contextIsolation: true`.
   - **`renderer/pill/`**: Minimal floating capsule with a `requestAnimationFrame`-interpolated 9-bar waveform, elapsed recording timer, and crisp SVG status indicators.
   - **`renderer/settings/`**: Two-pane macOS interface with five views: *Overview* (including live dictation playground), *Providers*, *Dictation*, *History*, and *Permissions*.

## Dictation State Machine

```mermaid
flowchart LR
    idle([idle]) -->|fn_down| recording([recording])
    recording -->|"fn_up (≥ 200 ms)"| transcribing([transcribing])
    recording -->|"combo / < 200 ms"| idle
    recording -->|Esc| cancelled([cancelled])
    transcribing -->|"silence / empty"| idle
    transcribing -->|"cleanup ON"| cleaning([cleaning])
    transcribing -->|"cleanup OFF"| pasting([pasting])
    transcribing -->|Esc| cancelled
    cleaning -->|"polished or fallback"| pasting
    cleaning -->|Esc| cancelled
    pasting -->|ok| done([done])
    transcribing -->|error| error([error])
    pasting -->|error| error
    done -->|650 ms| idle
    cancelled -->|650 ms| idle
    error -->|2000 ms| idle
```

## Helper JSON-Lines Protocol

- **Helper → Main (`stdout`):**
  - `{"event":"ready"}`
  - `{"event":"fn_down","ts":number}`
  - `{"event":"fn_up","wavPath":string,"durationMs":number}`
  - `{"event":"cancel","reason":"esc" | "combo_key" | "too_short"}`
  - `{"event":"level","rms":number}`
  - `{"event":"permissions","accessibility":boolean,"microphone":"granted" | "denied" | "not_determined"}`
  - `{"event":"paste_done","ok":boolean,"error"?:string}`
  - `{"event":"error","message":string}`
- **Main → Helper (`stdin`):**
  - `{"cmd":"ping"}`
  - `{"cmd":"check_permissions"}`
  - `{"cmd":"paste","text":string,"restoreClipboard":boolean}`
  - `{"cmd":"cancel_recording"}`

## Security & Privacy Model

- **Local-only audio staging:** Audio is recorded strictly while `Fn` is held and written to a temporary WAV file in `/tmp` that is unlinked in a `finally` block as soon as transcription ends or is cancelled.
- **No telemetry:** Whisper Loom sends zero analytics, crash reports, or usage pings. Network requests go solely to your configured local or OpenRouter endpoint.
- **Keychain-backed secrets:** API keys are encrypted at rest with Electron `safeStorage` and stored in a `0600` config file. Keys are never logged.
- **Hardened renderer & bundle:** All windows run with `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`. Packaged macOS builds flip Electron security fuses (`RunAsNode: false`, `EnableCookieEncryption: true`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `OnlyLoadAppFromAsar: true`) before code signing.
