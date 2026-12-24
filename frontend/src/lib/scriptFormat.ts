import { BadgeVariant } from "@/components/ui";
import {
  LANGUAGE_OPTIONS,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptStatus,
  SupportedLanguage,
} from "./api";

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function getScriptStatusMeta(status: ScriptStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "draft":
      return { label: "Draft", variant: "draft" };
    case "submitted":
      return { label: "Submitted", variant: "review" };
    case "in_review":
      return { label: "In Review", variant: "review" };
    case "changes_requested":
      return { label: "Changes Requested", variant: "changes" };
    case "approved":
      return { label: "Approved", variant: "approved" };
    case "rejected":
      return { label: "Rejected", variant: "failed" };
    case "audio_generated":
      return { label: "Audio Generated", variant: "generated" };
    case "archived":
      return { label: "Archived", variant: "neutral" };
  }
}

export function getContentTypeLabel(contentType: ScriptContentType): string {
  return (
    SCRIPT_CONTENT_TYPE_OPTIONS.find((opt) => opt.value === contentType)?.label ?? contentType
  );
}

export function getLanguageLabel(language: SupportedLanguage, includeNative = false): string {
  const found = LANGUAGE_OPTIONS.find((opt) => opt.value === language);
  if (!found) return language.toUpperCase();
  return includeNative ? found.label : found.shortLabel;
}

export const TTS_PROVIDER_LABELS: Record<string, string> = {
  lares: "Octo / Lares Studio",
  elevenlabs: "ElevenLabs",
  edge_tts: "Edge TTS (Free)",
  sarvam: "Sarvam AI",
  google_tts: "Google Cloud TTS",
  azure_speech: "Azure Speech",
  local_studio: "Offline Preview",
};

export function getTtsProviderLabel(providerKey: string): string {
  return TTS_PROVIDER_LABELS[providerKey] ?? providerKey;
}
