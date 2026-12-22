import type { SupportedLanguage } from "./api";

/**
 * Normalize Malayalam/Tamil/English Unicode text to NFC so vowel-sign
 * encodings remain consistent across editors, search, and TTS providers.
 */
export function normalizeScriptText(text: string): string {
  return text.normalize("NFC");
}

/**
 * Estimate radio reading duration in seconds.
 * Malayalam and Tamil are agglutinative (fewer spaces, longer compound words),
 * so character-density pacing (~11.5 non-space chars/sec for RJ delivery) is
 * more reliable than naive English whitespace word counting.
 */
export function estimateReadingDurationSeconds(text: string, language: SupportedLanguage): number {
  const cleaned = normalizeScriptText(text).trim();
  if (!cleaned) return 0;

  if (language === "ml" || language === "ta") {
    const nonSpaceChars = cleaned.replace(/\s+/g, "").length;
    return Math.max(1, Math.round(nonSpaceChars / 11.5));
  }

  const words = cleaned.split(/\s+/).filter(Boolean).length;
  // ~145 words per minute for clear English radio delivery
  return Math.max(1, Math.round((words / 145) * 60));
}
