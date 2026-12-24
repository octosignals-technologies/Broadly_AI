export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : `Request failed (${res.status})`;
    throw new ApiError(detail, res.status);
  }
  return data as T;
}

export type SupportedLanguage = "ml" | "ta" | "en";

export const LANGUAGE_OPTIONS: Array<{
  value: SupportedLanguage;
  label: string;
  shortLabel: string;
  badge: string;
}> = [
  { value: "ml", label: "Malayalam (മലയാളം)", shortLabel: "Malayalam", badge: "ML" },
  { value: "ta", label: "Tamil (தமிழ்)", shortLabel: "Tamil", badge: "TA" },
  { value: "en", label: "English", shortLabel: "English", badge: "EN" },
];

export interface StationMembershipSummary {
  station_id: string;
  station_name: string;
  station_slug: string;
  default_language: SupportedLanguage;
  role: "station_admin" | "reviewer" | "rj";
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_platform_admin: boolean;
  preferred_language: SupportedLanguage;
  stations: StationMembershipSummary[];
}

export interface HealthResponse {
  status: "ok" | "degraded";
  services: {
    postgres: boolean;
    job_queue: boolean;
    media_storage: boolean;
  };
  languages: string[];
}

export interface StationOut {
  id: string;
  name: string;
  slug: string;
  default_language: SupportedLanguage;
  require_approval_before_audio: boolean;
  allow_self_approval: boolean;
  is_active: boolean;
  created_at: string;
}

export interface ProgramOut {
  id: string;
  station_id: string;
  name: string;
  slug: string;
  description: string | null;
  schedule_info: string | null;
  default_language: SupportedLanguage;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type ScriptContentType =
  | "rj_link"
  | "morning_evening_show"
  | "news_summary"
  | "traffic_weather"
  | "event_announcement"
  | "promo_ad"
  | "station_id_intro"
  | "interview_prompt"
  | "psa";

export type ScriptStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "changes_requested"
  | "approved"
  | "rejected"
  | "audio_generated"
  | "archived";

export type RevisionSourceType = "manual" | "pasted" | "ai_draft";

export interface ScriptRevisionOut {
  id: string;
  script_id: string;
  revision_number: number;
  content: string;
  estimated_duration_seconds: number;
  source_type: RevisionSourceType;
  ai_model_used: string | null;
  review_status: string;
  change_note: string | null;
  created_by_id: string | null;
  created_at: string;
}

export interface ScriptLatestAudioOut {
  id: string;
  revision_number: number;
  voice_name: string;
  file_format: string;
  file_size_bytes: number;
  duration_seconds: number;
}

export interface ScriptSummaryOut {
  id: string;
  station_id: string;
  program_id: string | null;
  program_name: string | null;
  title: string;
  language: SupportedLanguage;
  content_type: ScriptContentType;
  topic: string | null;
  target_duration_seconds: number | null;
  status: ScriptStatus;
  is_archived: boolean;
  current_revision_id: string | null;
  current_revision_number: number;
  estimated_duration_seconds: number;
  created_by_id: string | null;
  created_at: string;
  updated_at: string;
  latest_audio?: ScriptLatestAudioOut | null;
}

export interface ScriptDetailOut extends ScriptSummaryOut {
  current_content: string;
  revisions: ScriptRevisionOut[];
}

export const SCRIPT_CONTENT_TYPE_OPTIONS: Array<{ value: ScriptContentType; label: string }> = [
  { value: "rj_link", label: "RJ Link / Talk Segment" },
  { value: "morning_evening_show", label: "Morning / Evening Show" },
  { value: "news_summary", label: "News Summary" },
  { value: "traffic_weather", label: "Traffic & Weather" },
  { value: "event_announcement", label: "Event Announcement" },
  { value: "promo_ad", label: "Promo / Ad Read" },
  { value: "station_id_intro", label: "Station ID & Intro" },
  { value: "interview_prompt", label: "Interview Prompts" },
  { value: "psa", label: "Public Service Announcement" },
];

export interface AIProviderInfoOut {
  configured: boolean;
  is_mock_fallback: boolean;
  supported_languages: string[];
}

export interface AIDraftOption {
  index: number;
  content: string;
  estimated_duration_seconds: number;
}

export type GenerationMode = "variations" | "continuous";

export interface AIScriptGenerateResponse {
  is_draft: boolean;
  is_mock_fallback: boolean;
  requires_factual_verification: boolean;
  generation_mode?: GenerationMode;
  drafts: AIDraftOption[];
}

export type TransformAction =
  | "rewrite"
  | "conversational"
  | "simplify"
  | "shorten"
  | "expand"
  | "translate"
  | "alt_openings_closings";

export interface AIScriptTransformResponse {
  action: TransformAction;
  is_draft: boolean;
  is_mock_fallback: boolean;
  content: string;
  estimated_duration_seconds: number;
}

export const AI_TONE_OPTIONS: Array<{ value: string; label: string; description: string }> = [
  { value: "warm_conversational", label: "Warm & Conversational", description: "Friendly everyday RJ chat" },
  { value: "rj_energetic", label: "High-Energy RJ", description: "Upbeat morning/evening drive pace" },
  { value: "crisp_announcement", label: "Crisp Announcement", description: "Clear traffic, weather, or event info" },
  { value: "formal_news", label: "News / Bulletin", description: "Neutral, factual, measured delivery" },
  { value: "upbeat_promo", label: "Promo / Commercial", description: "Punchy promotional read" },
];

export type ReviewDecision = "submitted" | "approved" | "changes_requested" | "rejected";

export interface ScriptReviewOut {
  id: string;
  script_id: string;
  script_revision_id: string;
  revision_number: number;
  actor_user_id: string | null;
  actor_name: string | null;
  decision: ReviewDecision;
  comment: string | null;
  created_at: string;
}

export interface ReviewQueueItemOut {
  id: string;
  title: string;
  language: SupportedLanguage;
  status: ScriptStatus;
  current_revision_number: number;
  estimated_duration_seconds: number;
  author_name: string | null;
  updated_at: string;
}

export interface NotificationOut {
  id: string;
  title: string;
  message: string;
  link_path: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ProviderConfigOut {
  id: string;
  provider_key: string;
  display_name: string;
  category: "llm" | "tts";
  model_name: string;
  base_url: string | null;
  has_api_key: boolean;
  masked_api_key: string | null;
  is_enabled: boolean;
  is_default: boolean;
  updated_at: string;
}

export interface AdminMembershipOut {
  membership_id: string;
  station_id: string;
  station_name: string;
  role: "station_admin" | "reviewer" | "rj";
  is_active: boolean;
}

export interface AdminUserOut {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_platform_admin: boolean;
  preferred_language: SupportedLanguage;
  created_at: string;
  memberships: AdminMembershipOut[];
}

export interface StationMemberOut {
  membership_id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: "station_admin" | "reviewer" | "rj";
  is_active: boolean;
  preferred_language: SupportedLanguage;
}

export type DeliveryMode = "rj_expressive" | "standard_announcement";
export type GenerationJobStatus = "queued" | "processing" | "succeeded" | "failed";

export interface VoiceCapabilities {
  supports_speed?: boolean;
  min_speed?: number;
  max_speed?: number;
  supports_pitch?: boolean;
  min_pitch?: number;
  max_pitch?: number;
  supports_style?: boolean;
  supported_styles?: string[];
  supported_formats?: string[];
}

export interface VoicePresetOut {
  id: string;
  provider_key: string;
  voice_code: string;
  display_name: string;
  language: SupportedLanguage;
  gender: string | null;
  description: string | null;
  delivery_modes: DeliveryMode[];
  capabilities: VoiceCapabilities;
  is_configured: boolean;
}

export interface AudioAssetOut {
  id: string;
  station_id: string;
  script_id: string;
  script_revision_id: string;
  revision_number: number;
  generation_job_id: string | null;
  title: string;
  voice_name: string;
  provider_key: string;
  language: SupportedLanguage;
  delivery_mode: DeliveryMode;
  voice_config: Record<string, unknown>;
  file_format: string;
  file_size_bytes: number;
  duration_seconds: number;
  is_archived: boolean;
  created_at: string;
}

export interface GenerationJobOut {
  id: string;
  station_id: string;
  script_id: string;
  script_revision_id: string;
  voice_preset_id: string;
  voice_name: string;
  provider_key: string;
  delivery_mode: DeliveryMode;
  voice_config: Record<string, unknown>;
  output_format: string;
  status: GenerationJobStatus;
  error_message: string | null;
  audio_asset_id: string | null;
  audio_asset: AudioAssetOut | null;
  created_at: string;
  completed_at: string | null;
}

export interface QuotaStatusOut {
  enforce_quotas: boolean;
  ai_requests_used_month: number;
  monthly_ai_requests_limit: number;
  tts_seconds_used_month: number;
  monthly_tts_seconds_limit: number;
}

export interface LanguageBreakdownOut {
  language: SupportedLanguage;
  scripts_count: number;
  audio_assets_count: number;
  audio_duration_seconds: number;
  ai_requests: number;
}

export interface ProviderUsageBreakdownOut {
  provider: string;
  operation_type: string;
  calls: number;
  failed_calls: number;
  total_input_units: number;
  total_output_units: number;
}

export interface DailyUsagePointOut {
  day: string;
  ai_requests: number;
  tts_jobs: number;
  tts_seconds: number;
}

export interface VoiceUsageBreakdownOut {
  voice_preset_id: string | null;
  voice_code: string;
  voice_name: string;
  provider_key: string;
  language: SupportedLanguage;
  jobs_succeeded: number;
  jobs_failed: number;
  audio_assets_count: number;
  total_duration_seconds: number;
  total_storage_bytes: number;
  avg_generation_seconds: number | null;
}

export interface ContentTypeBreakdownOut {
  content_type: ScriptContentType;
  scripts_count: number;
  approved_count: number;
}

export interface FormatBreakdownOut {
  file_format: string;
  assets_count: number;
  total_duration_seconds: number;
  total_storage_bytes: number;
}

export interface DeliveryModeBreakdownOut {
  delivery_mode: string;
  assets_count: number;
  total_duration_seconds: number;
}

export interface ContributorBreakdownOut {
  user_id: string | null;
  user_name: string;
  scripts_created: number;
  ai_requests: number;
  audio_generated: number;
  audio_duration_seconds: number;
}

export interface StationAnalyticsOut {
  station_id: string;
  station_name: string;
  window_days: number;
  total_scripts: number;
  approved_scripts: number;
  ai_assisted_scripts: number;
  manual_scripts: number;
  total_audio_assets: number;
  total_audio_duration_seconds: number;
  total_storage_bytes: number;
  ai_requests_in_window: number;
  tts_jobs_succeeded_in_window: number;
  tts_jobs_failed_in_window: number;
  tts_success_rate: number;
  avg_tts_latency_seconds: number | null;
  quota: QuotaStatusOut;
  by_language: LanguageBreakdownOut[];
  by_provider: ProviderUsageBreakdownOut[];
  by_voice: VoiceUsageBreakdownOut[];
  by_content_type: ContentTypeBreakdownOut[];
  by_format: FormatBreakdownOut[];
  by_delivery_mode: DeliveryModeBreakdownOut[];
  top_contributors: ContributorBreakdownOut[];
  daily_trend: DailyUsagePointOut[];
}

export interface AuditEventOut {
  id: string;
  station_id: string | null;
  station_name: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PlatformStationSummaryOut {
  station_id: string;
  station_name: string;
  slug: string;
  default_language: SupportedLanguage;
  is_active: boolean;
  scripts_count: number;
  audio_assets_count: number;
  total_storage_bytes: number;
  ai_requests_month: number;
  monthly_ai_requests_limit: number;
  tts_seconds_month: number;
  monthly_tts_seconds_limit: number;
  enforce_quotas: boolean;
}

export interface PlatformAnalyticsOut {
  window_days: number;
  total_stations: number;
  active_users: number;
  total_scripts: number;
  total_audio_assets: number;
  total_audio_duration_seconds: number;
  total_storage_bytes: number;
  ai_requests_in_window: number;
  tts_jobs_in_window: number;
  stations: PlatformStationSummaryOut[];
}

export interface PronunciationOut {
  id: string;
  station_id: string;
  source_term: string;
  spoken_replacement: string;
  language: SupportedLanguage;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PronunciationPreviewResponse {
  original_text: string;
  spoken_text: string;
  replacements_applied: number;
}

export interface ScriptTemplateOut {
  id: string;
  station_id: string;
  name: string;
  language: SupportedLanguage;
  content_type: ScriptContentType;
  default_duration_seconds: number;
  topic_hint: string | null;
  template_text: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminVoicePresetOut {
  id: string;
  provider_key: string;
  voice_code: string;
  display_name: string;
  language: SupportedLanguage;
  gender: string | null;
  description: string | null;
  capabilities: VoiceCapabilities;
  is_active: boolean;
  created_at: string;
}
