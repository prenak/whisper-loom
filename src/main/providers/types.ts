import type { BackendKind, ConnectionTestResult, ModelCatalog } from "../../shared/types";

export interface SttRequestOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  language: string;
  signal?: AbortSignal;
}

export interface SttResult {
  rawText: string;
  normalizedText: string;
  skippedSilence?: boolean;
  costUsd?: number;
  durationSec?: number;
}

export interface SttProvider {
  readonly kind: BackendKind;
  transcribe(wavPath: string, options: SttRequestOptions): Promise<SttResult>;
  listModels(baseUrl: string, apiKey: string): Promise<ModelCatalog>;
  testConnection(baseUrl: string, apiKey: string): Promise<ConnectionTestResult>;
}

export interface CleanupOptions {
  backend: BackendKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CleanupResult {
  text: string;
  fellBack: boolean;
  costUsd?: number;
  error?: string;
}

/**
 * Strips any inline <think>...</think> blocks defensively and normalizes whitespace.
 */
export function stripThinkBlocks(input: string): string {
  return input.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Trims leading/trailing whitespace and collapses repeated spaces while preserving newlines.
 */
export function normalizeTranscript(input: string): string {
  return stripThinkBlocks(input)
    .replace(/[^\S\r\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
