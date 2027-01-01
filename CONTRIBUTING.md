# Contributing to Whisper Loom

Thanks for your interest in contributing to Whisper Loom! Every bug report, UX improvement, documentation fix, and pull request helps make local-first macOS dictation better.

## Development Setup

1. Ensure you are on **macOS (Apple Silicon)** with **Node.js 22+**, **pnpm**, and **Xcode Command Line Tools** (`swiftc`).
2. Fork and clone the repository:
   ```bash
   git clone https://github.com/<your-username>/whisper-loom.git
   cd whisper-loom
   pnpm install
   ```
3. Run the app locally:
   ```bash
   cp .env.example .env   # optional: add OMLX_API_KEY / OPENROUTER_API_KEY
   pnpm run dev
   ```

## Workflow

1. Create a descriptive feature or fix branch from `main`.
2. Keep changes focused and small. Match existing TypeScript strictness (`noUncheckedIndexedAccess`), formatting, and native macOS design tokens.
3. Add or update Vitest unit tests under `tests/` when changing logic in `src/main/` or `src/shared/`.
4. Verify everything passes before opening a PR:
   ```bash
   pnpm run check
   pnpm run build
   ```
5. Open a pull request against `main` using the PR template.

## Security & Privacy Guidelines

- Never commit API keys, `.env` files, personal paths, or temporary recordings.
- Keep `src/preload/index.ts` free of runtime local imports (`sandbox: true` requirement).
- Preserve temporary WAV deletion in `finally` blocks whenever touching `src/main/orchestrator.ts` or `native/macos-helper/main.swift`.

## Code of Conduct

By participating, you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).
