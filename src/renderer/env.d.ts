import type { WhisperLoomApi } from "../preload/index";

declare global {
  interface Window {
    whisperLoom: WhisperLoomApi;
  }
}
