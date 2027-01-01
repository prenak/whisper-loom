# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report security issues privately using [GitHub Security Advisories](https://github.com/prenak/whisper-loom/security/advisories/new). Please include:

- A description of the vulnerability and potential impact
- Steps to reproduce or a proof of concept
- Your macOS version, architecture, and Whisper Loom version

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Security & Privacy Architecture

- **No telemetry:** Whisper Loom does not send analytics, crash reports, or usage metrics.
- **Ephemeral recordings:** Microphone audio is written to a temp WAV file strictly while `Fn` is held and deleted immediately when transcription finishes or is cancelled.
- **Encrypted API keys:** API keys entered in the UI are encrypted via Electron `safeStorage` (macOS Keychain) and stored in a `0600` config file.
- **Sandboxed UI:** All `BrowserWindow` instances run with `sandbox: true`, `contextIsolation: true`, and `nodeIntegration: false`.
- **Electron security fuses:** Packaged builds disable `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, and `EnableNodeCliInspectArguments`, enable `EnableCookieEncryption` and `OnlyLoadAppFromAsar`, and are code-signed after fuses are applied.
