import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Clock,
  Eraser,
  FileText,
  Gauge,
  HardDrive,
  Headphones,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  createPresetDateRange,
  DataTable,
  DateRangePicker,
  DateRangeValue,
  DonutChart,
  Dropdown,
  HorizontalBarList,
  Input,
  MeterBar,
  MetricStatCard,
  MiniTrendChart,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  HealthResponse,
  LANGUAGE_OPTIONS,
  ScriptSummaryOut,
  StationAnalyticsOut,
  StationOut,
  SupportedLanguage,
  VoiceUsageBreakdownOut,
} from "@/lib/api";
import { estimateReadingDurationSeconds, normalizeScriptText } from "@/lib/malayalam";
import { formatDuration, getContentTypeLabel, getLanguageLabel } from "@/lib/scriptFormat";

const SAMPLE_SCRIPTS: Record<SupportedLanguage, string> = {
  ml: "നമസ്കാരം കൊച്ചി! ഇന്നത്തെ മോർണിംഗ് ഡ്രൈവിലേക്ക് എല്ലാവർക്കും സ്വാഗതം. നല്ലൊരു മഴക്കാല പ്രഭാതത്തിൽ നമുക്ക് പുതിയ വിശേഷങ്ങളിലേക്ക് കടക്കാം.",
  ta: "வணக்கம் சென்னை! 98.3 FM காலை நேர நிகழ்ச்சிக்கு உங்களை அன்புடன் வரவேற்கிறோம். இன்றைய முக்கிய தகவல்கள் மற்றும் இனிமையான பாடல்களுடன் இணைந்திருங்கள்.",
  en: "Good morning Kochi! You're tuned into Morning Drive on 98.3 FM. Stay with us for live traffic updates and your favorite hits coming up next.",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DashboardPage() {
  const { user, activeStation, refreshMe } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;

  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    createPresetDateRange(14, "Last 14 days")
  );
  const [trendMode, setTrendMode] = useState<"volume" | "duration">("volume");
  const [breakdownMode, setBreakdownMode] = useState<"pipeline" | "language" | "delivery">(
    "pipeline"
  );
  const [rankMode, setRankMode] = useState<"voice" | "content" | "team">("voice");

  const [createOpen, setCreateOpen] = useState(false);
  const [stationName, setStationName] = useState("");
  const [stationSlug, setStationSlug] = useState("");
  const [stationLang, setStationLang] = useState<SupportedLanguage>("ml");

  const [scratchLang, setScratchLang] = useState<SupportedLanguage>("ml");
  const [scratchText, setScratchText] = useState(SAMPLE_SCRIPTS.ml);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/health"),
  });

  const activeStationDetailQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId),
  });

  const analyticsQuery = useQuery({
    queryKey: ["dashboard-analytics", stationId, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      apiFetch<StationAnalyticsOut>(
        `/stations/${stationId}/analytics?start_date=${dateRange.startDate}&end_date=${dateRange.endDate}`
      ),
    enabled: Boolean(stationId),
  });

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId],
    queryFn: () => apiFetch<ScriptSummaryOut[]>(`/stations/${stationId}/scripts`),
    enabled: Boolean(stationId),
  });

  const stationsQuery = useQuery({
    queryKey: ["stations"],
    queryFn: () => apiFetch<StationOut[]>("/stations"),
    enabled: Boolean(user?.is_platform_admin),
  });

  const createStationMutation = useMutation({
    mutationFn: () =>
      apiFetch<StationOut>("/stations", {
        method: "POST",
        body: JSON.stringify({
          name: stationName.trim(),
          slug: stationSlug.trim().toLowerCase(),
          default_language: stationLang,
          require_approval_before_audio: true,
          allow_self_approval: false,
        }),
      }),
    onSuccess: async (created) => {
      toast({
        title: "Station created",
        description: `${created.name} is now active.`,
        variant: "success",
      });
      setStationName("");
      setStationSlug("");
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["stations"] });
      await refreshMe();
    },
    onError: (err) => {
      toast({
        title: "Could not create station",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const updatePolicyMutation = useMutation({
    mutationFn: (patch: { require_approval_before_audio?: boolean; allow_self_approval?: boolean }) =>
      apiFetch<StationOut>(`/stations/${stationId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      toast({ title: "Station policy updated", variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["station", stationId] });
      await queryClient.invalidateQueries({ queryKey: ["stations"] });
    },
    onError: (err) => {
      toast({
        title: "Policy update failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const isStationAdmin = activeStation?.role === "station_admin";
  const normalizedScratch = normalizeScriptText(scratchText);
  const estSeconds = estimateReadingDurationSeconds(normalizedScratch, scratchLang);
  const charCount = normalizedScratch.replace(/\s+/g, "").length;
  const wordCount = normalizedScratch.trim() ? normalizedScratch.trim().split(/\s+/).length : 0;

  const analytics = analyticsQuery.data;

  const trendPoints = useMemo(() => {
    const raw = analytics?.daily_trend ?? [];
    if (trendMode === "duration") {
      return raw.map((pt) => ({
        label: pt.day.slice(5),
        primary: pt.tts_seconds,
        secondary: pt.tts_jobs,
        detail: `${formatDuration(pt.tts_seconds)} audio`,
      }));
    }
    return raw.map((pt) => ({
      label: pt.day.slice(5),
      primary: pt.ai_requests,
      secondary: pt.tts_jobs,
      detail: pt.tts_seconds > 0 ? formatDuration(pt.tts_seconds) : undefined,
    }));
  }, [analytics?.daily_trend, trendMode]);

  const pipelineSegments = useMemo(() => {
    const list = scriptsQuery.data ?? [];
    const counts = {
      draft: 0,
      in_review: 0,
      changes_requested: 0,
      approved: 0,
      audio_generated: 0,
    };
    for (const s of list) {
      if (s.status in counts) {
        counts[s.status as keyof typeof counts] += 1;
      }
    }
    return [
      { key: "audio_generated", label: "Audio Ready", value: counts.audio_generated, color: "#38bdf8" },
      { key: "approved", label: "Approved", value: counts.approved, color: "#34d399" },
      { key: "in_review", label: "In Review", value: counts.in_review, color: "#fbbf24" },
      { key: "changes_requested", label: "Changes", value: counts.changes_requested, color: "#fb923c" },
      { key: "draft", label: "Draft", value: counts.draft, color: "#71717a" },
    ];
  }, [scriptsQuery.data]);

  const languageSegments = useMemo(() => {
    const byLang = analytics?.by_language ?? [];
    const ml = byLang.find((l) => l.language === "ml");
    const ta = byLang.find((l) => l.language === "ta");
    const en = byLang.find((l) => l.language === "en");
    return [
      {
        key: "ml",
        label: "Malayalam",
        value: ml?.scripts_count ?? 0,
        color: "#ea580c",
        sublabel: `${ml?.audio_assets_count ?? 0} audio`,
      },
      {
        key: "ta",
        label: "Tamil",
        value: ta?.scripts_count ?? 0,
        color: "#f59e0b",
        sublabel: `${ta?.audio_assets_count ?? 0} audio`,
      },
      {
        key: "en",
        label: "English",
        value: en?.scripts_count ?? 0,
        color: "#38bdf8",
        sublabel: `${en?.audio_assets_count ?? 0} audio`,
      },
    ];
  }, [analytics?.by_language]);

  const deliverySegments = useMemo(() => {
    const modes = analytics?.by_delivery_mode ?? [];
    const rj = modes.find((m) => m.delivery_mode === "rj_expressive");
    const std = modes.find((m) => m.delivery_mode === "standard_announcement");
    return [
      {
        key: "rj_expressive",
        label: "RJ Expressive",
        value: rj?.assets_count ?? 0,
        color: "#ea580c",
        sublabel: rj ? formatDuration(Math.round(rj.total_duration_seconds)) : undefined,
      },
      {
        key: "standard_announcement",
        label: "Standard",
        value: std?.assets_count ?? 0,
        color: "#34d399",
        sublabel: std ? formatDuration(Math.round(std.total_duration_seconds)) : undefined,
      },
    ];
  }, [analytics?.by_delivery_mode]);

  const rankedBarItems = useMemo(() => {
    if (!analytics) return [];
    if (rankMode === "voice") {
      return analytics.by_voice.slice(0, 6).map((v) => ({
        key: v.voice_preset_id ?? `${v.provider_key}-${v.voice_code}`,
        label: v.voice_name,
        sublabel: v.voice_code,
        value: v.audio_assets_count + v.jobs_failed,
        valueLabel: `${v.audio_assets_count} takes · ${formatDuration(Math.round(v.total_duration_seconds))}`,
        badge: <Badge variant="brand">{v.language.toUpperCase()}</Badge>,
        colorClass: v.jobs_failed > 0 && v.audio_assets_count === 0 ? "bg-rose-500" : "bg-orange-500",
      }));
    }
    if (rankMode === "content") {
      return analytics.by_content_type.map((c) => ({
        key: c.content_type,
        label: getContentTypeLabel(c.content_type),
        value: c.scripts_count,
        valueLabel: `${c.scripts_count} scripts (${c.approved_count} approved)`,
        colorClass: "bg-sky-400",
      }));
    }
    return analytics.top_contributors.map((u, idx) => ({
      key: u.user_id ?? `contrib-${idx}`,
      label: u.user_name,
      value: u.scripts_created + u.audio_generated + u.ai_requests,
      valueLabel: `${u.scripts_created}s · ${u.audio_generated}a · ${u.ai_requests}ai`,
      colorClass: "bg-emerald-400",
    }));
  }, [analytics, rankMode]);

  const approvalRate =
    analytics && analytics.total_scripts > 0
      ? Math.round((analytics.approved_scripts / analytics.total_scripts) * 100)
      : 0;

  const avgTakeSec =
    analytics && analytics.total_audio_assets > 0
      ? Math.round(analytics.total_audio_duration_seconds / analytics.total_audio_assets)
      : 0;

  const formatSummary =
    analytics && analytics.by_format.length > 0
      ? analytics.by_format.map((f) => `${f.file_format.toUpperCase()} (${f.assets_count})`).join(" · ")
      : "No takes in window";

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Page Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Station Workspace
          </h1>
          <p className="text-xs text-zinc-400">
            {activeStation
              ? `${activeStation.station_name} · Voice ID performance, pipeline funnel, production telemetry & governance.`
              : "Broadcast availability, Malayalam & English script timing, and station governance."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker value={dateRange} onChange={setDateRange} size="sm" />
          <Link to="/analytics">
            <Button size="sm" variant="secondary" leftIcon={<BarChart3 className="h-3.5 w-3.5" />}>
              Full Analytics
            </Button>
          </Link>
          {user?.is_platform_admin && (
            <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>
              New Station
            </Button>
          )}
        </div>
      </div>

      {/* Analyst KPI Strip (6 Metrics) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <MetricStatCard
          label="Total Scripts"
          value={analytics?.total_scripts ?? 0}
          loading={Boolean(stationId) && analyticsQuery.isLoading}
          icon={<FileText className="h-4 w-4" />}
          badge={analytics ? <Badge variant="approved">{approvalRate}%</Badge> : undefined}
          subtext={`${analytics?.ai_assisted_scripts ?? 0} AI · ${analytics?.manual_scripts ?? 0} manual`}
        />

        <MetricStatCard
          label="Audio Takes"
          value={analytics?.total_audio_assets ?? 0}
          loading={Boolean(stationId) && analyticsQuery.isLoading}
          icon={<Headphones className="h-4 w-4" />}
          subtext={`${formatDuration(Math.round(analytics?.total_audio_duration_seconds ?? 0))} · avg ${formatDuration(avgTakeSec)}`}
        />

        <MetricStatCard
          label={`Ops (${analytics ? `${analytics.window_days}d` : "—"})`}
          value={(analytics?.ai_requests_in_window ?? 0) + (analytics?.tts_jobs_succeeded_in_window ?? 0)}
          loading={Boolean(stationId) && analyticsQuery.isLoading}
          icon={<Activity className="h-4 w-4" />}
          subtext={`${analytics?.ai_requests_in_window ?? 0} AI · ${analytics?.tts_jobs_succeeded_in_window ?? 0} TTS`}
        />

        <MetricStatCard
          label="TTS Reliability"
          value={analytics ? `${analytics.tts_success_rate}%` : "—"}
          loading={Boolean(stationId) && analyticsQuery.isLoading}
          icon={<Gauge className="h-4 w-4" />}
          badge={
            analytics && analytics.tts_jobs_failed_in_window > 0 ? (
              <Badge variant="failed">{analytics.tts_jobs_failed_in_window} err</Badge>
            ) : undefined
          }
          subtext={
            analytics?.avg_tts_latency_seconds != null
              ? `Avg synth: ${analytics.avg_tts_latency_seconds}s`
              : "No timed jobs yet"
          }
        />

        <MetricStatCard
          label="Active Voices"
          value={analytics?.by_voice.length ?? 0}
          loading={Boolean(stationId) && analyticsQuery.isLoading}
          icon={<Mic className="h-4 w-4" />}
          subtext={
            analytics?.by_voice[0]
              ? `Top: ${analytics.by_voice[0].voice_code.slice(0, 16)}`
              : "No voice jobs in window"
          }
        />

        <MetricStatCard
          label="Media & Health"
          value={formatBytes(analytics?.total_storage_bytes ?? 0)}
          loading={healthQuery.isLoading || (Boolean(stationId) && analyticsQuery.isLoading)}
          icon={<HardDrive className="h-4 w-4" />}
          badge={
            healthQuery.data ? (
              <span
                title={healthQuery.data.status === "ok" ? "All Services OK" : "Degraded"}
                className={`h-2 w-2 rounded-full ${
                  healthQuery.data.status === "ok" ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
            ) : undefined
          }
          subtext={formatSummary}
        />
      </div>

      {/* Time-Series & Multi-Dimension Breakdown */}
      {stationId && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Production Telemetry Trend</CardTitle>
                <CardDescription>
                  {trendMode === "volume"
                    ? "Daily AI draft volume vs synthesized audio takes (UTC)."
                    : "Daily synthesized audio seconds vs completed TTS jobs (UTC)."}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-white/[0.08] bg-[#16181D] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTrendMode("volume")}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      trendMode === "volume"
                        ? "bg-orange-600 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Volume
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMode("duration")}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      trendMode === "duration"
                        ? "bg-orange-600 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Duration
                  </button>
                </div>
                <Badge variant="neutral">
                  {dateRange.label ?? `${dateRange.startDate} → ${dateRange.endDate}`}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <MiniTrendChart
                data={trendPoints}
                primaryLabel={trendMode === "volume" ? "AI Requests" : "Audio Secs"}
                secondaryLabel="Audio Jobs"
                loading={analyticsQuery.isLoading}
              />
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>
                  {breakdownMode === "pipeline"
                    ? "Script Pipeline"
                    : breakdownMode === "language"
                      ? "Language Mix"
                      : "Delivery Style"}
                </CardTitle>
                <CardDescription>
                  {breakdownMode === "pipeline"
                    ? "Active scripts by editorial status"
                    : breakdownMode === "language"
                      ? "Malayalam & English script share"
                      : "RJ Expressive vs Standard takes in window"}
                </CardDescription>
              </div>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#16181D] p-0.5 text-[11px]">
                {(
                  [
                    { key: "pipeline", label: "Pipeline" },
                    { key: "language", label: "Lang" },
                    { key: "delivery", label: "Style" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setBreakdownMode(item.key)}
                    className={`rounded-md px-2 py-1 font-medium transition ${
                      breakdownMode === item.key
                        ? "bg-orange-600 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <DonutChart
                segments={
                  breakdownMode === "pipeline"
                    ? pipelineSegments
                    : breakdownMode === "language"
                      ? languageSegments
                      : deliverySegments
                }
                centerLabel={
                  breakdownMode === "pipeline"
                    ? "Scripts"
                    : breakdownMode === "language"
                      ? "Total"
                      : "Takes"
                }
                loading={
                  breakdownMode === "pipeline" ? scriptsQuery.isLoading : analyticsQuery.isLoading
                }
              />

              {analytics && (
                <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                  <MeterBar
                    label="Monthly AI Quota"
                    used={analytics.quota.ai_requests_used_month}
                    limit={analytics.quota.monthly_ai_requests_limit}
                  />
                  <MeterBar
                    label="Monthly Audio Quota"
                    used={analytics.quota.tts_seconds_used_month}
                    limit={analytics.quota.monthly_tts_seconds_limit}
                    usedLabel={formatDuration(analytics.quota.tts_seconds_used_month)}
                    limitLabel={formatDuration(analytics.quota.monthly_tts_seconds_limit)}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Voice ID Performance Table (Full Width — No Horizontal Scroll) */}
      {stationId && (
        <Card>
          <CardHeader>
            <CardTitle>Voice ID Performance Breakdown</CardTitle>
            <CardDescription>
              Synthesis count, reliability, turnaround latency, runtime, and storage per Voice ID.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable<VoiceUsageBreakdownOut>
              className="rounded-none border-0"
              data={analytics?.by_voice ?? []}
              loading={analyticsQuery.isLoading}
              defaultPageSize={5}
              pageSizeOptions={[5, 10, 20]}
              itemLabel="voices"
              rowKey={(v) => v.voice_preset_id ?? `${v.provider_key}-${v.voice_code}`}
              emptyTitle="No voice synthesis activity in this range"
              emptyDescription="Generate audio in Voice Studio or widen the calendar date range."
              columns={[
                {
                  key: "voice",
                  header: "Voice & ID",
                  sortable: true,
                  sortValue: (v) => v.voice_name,
                  render: (v) => (
                    <div className="min-w-0 max-w-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-zinc-100">{v.voice_name}</span>
                        <Badge variant="brand">{v.language.toUpperCase()}</Badge>
                      </div>
                      <p className="truncate font-mono text-[11px] text-zinc-500">
                        {v.provider_key} · {v.voice_code}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "jobs",
                  header: "Jobs",
                  sortable: true,
                  sortValue: (v) => v.jobs_succeeded + v.jobs_failed,
                  className: "whitespace-nowrap",
                  render: (v) => (
                    <div className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-xs tabular-nums">
                      <span className="text-emerald-300">{v.jobs_succeeded} ok</span>
                      {v.jobs_failed > 0 && (
                        <Badge variant="failed">{v.jobs_failed} err</Badge>
                      )}
                    </div>
                  ),
                },
                {
                  key: "takes",
                  header: "Takes",
                  sortable: true,
                  sortValue: (v) => v.audio_assets_count,
                  className: "whitespace-nowrap",
                  render: (v) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-200">
                      {v.audio_assets_count}
                    </span>
                  ),
                },
                {
                  key: "duration",
                  header: "Runtime",
                  sortable: true,
                  sortValue: (v) => v.total_duration_seconds,
                  className: "whitespace-nowrap",
                  render: (v) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-200">
                      {formatDuration(Math.round(v.total_duration_seconds))}
                    </span>
                  ),
                },
                {
                  key: "size",
                  header: "Storage",
                  sortable: true,
                  sortValue: (v) => v.total_storage_bytes,
                  className: "whitespace-nowrap",
                  render: (v) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-400">
                      {formatBytes(v.total_storage_bytes)}
                    </span>
                  ),
                },
                {
                  key: "latency",
                  header: "Avg Latency",
                  align: "right",
                  sortable: true,
                  sortValue: (v) => v.avg_generation_seconds ?? 0,
                  className: "whitespace-nowrap",
                  render: (v) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-400">
                      {v.avg_generation_seconds != null ? `${v.avg_generation_seconds}s` : "—"}
                    </span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {/* Ranked Insights + Station Policy */}
      <div className="grid gap-5 lg:grid-cols-12">
        {stationId && (
          <Card className="lg:col-span-6">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>
                  {rankMode === "voice"
                    ? "Top Voice IDs"
                    : rankMode === "content"
                      ? "Segments by Format"
                      : "Team Productivity"}
                </CardTitle>
                <CardDescription>
                  {rankMode === "voice"
                    ? "Ranked by generated takes & runtime"
                    : rankMode === "content"
                      ? "Scripts & approval rate per show category"
                      : "Scripts, audio & AI ops per creator"}
                </CardDescription>
              </div>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#16181D] p-0.5 text-[11px]">
                {(
                  [
                    { key: "voice", label: "Voices" },
                    { key: "content", label: "Segments" },
                    { key: "team", label: "Team" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setRankMode(item.key)}
                    className={`rounded-md px-2 py-1 font-medium transition ${
                      rankMode === item.key
                        ? "bg-orange-600 text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              <HorizontalBarList
                items={rankedBarItems}
                loading={analyticsQuery.isLoading}
                emptyText="No matching activity in the selected date window."
              />
            </CardContent>
          </Card>
        )}

        <Card className={stationId ? "lg:col-span-6" : "lg:col-span-12"}>
          <CardHeader className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-orange-400" />
            <div>
              <CardTitle>Station Policy</CardTitle>
              <CardDescription>Editorial & audio rules</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {activeStationDetailQuery.isLoading ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : activeStationDetailQuery.data ? (
              <dl className="divide-y divide-white/[0.05] text-xs">
                <div className="flex items-center justify-between px-5 py-3">
                  <dt className="text-zinc-400">Default Language</dt>
                  <dd className="font-medium text-zinc-100">
                    {getLanguageLabel(activeStationDetailQuery.data.default_language)}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-5 py-3">
                  <dt className="text-zinc-400">Pre-Audio Approval</dt>
                  <dd className="flex items-center gap-2">
                    <Badge variant={activeStationDetailQuery.data.require_approval_before_audio ? "approved" : "neutral"}>
                      {activeStationDetailQuery.data.require_approval_before_audio ? "Mandatory" : "Optional"}
                    </Badge>
                    {isStationAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={updatePolicyMutation.isPending}
                        onClick={() =>
                          updatePolicyMutation.mutate({
                            require_approval_before_audio:
                              !activeStationDetailQuery.data!.require_approval_before_audio,
                          })
                        }
                      >
                        Toggle
                      </Button>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-5 py-3">
                  <dt className="text-zinc-400">Self-Approval (Non-Admins)</dt>
                  <dd className="flex items-center gap-2">
                    <span className="font-medium text-zinc-200">
                      {activeStationDetailQuery.data.allow_self_approval ? "Allowed" : "Restricted"}
                    </span>
                    {isStationAdmin && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={updatePolicyMutation.isPending}
                        onClick={() =>
                          updatePolicyMutation.mutate({
                            allow_self_approval: !activeStationDetailQuery.data!.allow_self_approval,
                          })
                        }
                      >
                        Toggle
                      </Button>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-5 py-3">
                  <dt className="text-zinc-400">Station Slug</dt>
                  <dd className="font-mono text-zinc-300">{activeStationDetailQuery.data.slug}</dd>
                </div>
              </dl>
            ) : (
              <p className="p-5 text-xs text-zinc-400">Select a station to view its policy.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Script Timing & Pace Check */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Script Timing & Pace Check</CardTitle>
            <CardDescription>
              Calibrated on-air read duration for Malayalam, Tamil, and English radio segments.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-mono tabular-nums text-zinc-400">
              {wordCount}w · {charCount}c
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2.5 py-1 font-mono font-medium tabular-nums text-orange-300">
              <Clock className="h-3 w-3" />
              {formatDuration(estSeconds)}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="w-full sm:w-56">
              <Dropdown
                size="sm"
                value={scratchLang}
                onChange={(val) => setScratchLang(val as SupportedLanguage)}
                options={LANGUAGE_OPTIONS.map((l) => ({
                  value: l.value,
                  label: l.label,
                  badge: l.badge,
                }))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                onClick={() => setScratchText(SAMPLE_SCRIPTS[scratchLang])}
              >
                Load {getLanguageLabel(scratchLang)} Sample
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Eraser className="h-3.5 w-3.5" />}
                onClick={() => setScratchText("")}
              >
                Clear
              </Button>
            </div>
          </div>

          <Textarea
            rows={4}
            placeholder="Paste or type your Malayalam / Tamil / English radio segment here..."
            value={scratchText}
            onChange={(e) => setScratchText(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* Platform Admin Station Directory */}
      {user?.is_platform_admin && (
        <Card>
          <CardHeader>
            <CardTitle>Radio Stations</CardTitle>
            <CardDescription>Tenant stations configured on this platform.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {stationsQuery.isError ? (
              <div className="p-5">
                <Alert variant="error" title="Failed to load stations">
                  {(stationsQuery.error as Error).message}
                </Alert>
              </div>
            ) : (
              <DataTable
                className="rounded-none border-0"
                data={stationsQuery.data ?? []}
                loading={stationsQuery.isLoading}
                rowKey={(st) => st.id}
                defaultPageSize={5}
                itemLabel="stations"
                emptyTitle="No radio stations yet"
                emptyDescription="Create your first station tenant to begin onboarding RJs and admins."
                emptyAction={
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    Create Station
                  </Button>
                }
                columns={[
                  {
                    key: "name",
                    header: "Station",
                    sortable: true,
                    sortValue: (st) => st.name,
                    render: (st) => (
                      <div>
                        <p className="font-medium text-zinc-100">{st.name}</p>
                        <p className="font-mono text-[11px] text-zinc-500">{st.slug}</p>
                      </div>
                    ),
                  },
                  {
                    key: "language",
                    header: "Default Language",
                    sortable: true,
                    sortValue: (st) => st.default_language,
                    render: (st) => (
                      <Badge variant="brand">
                        {getLanguageLabel(st.default_language)}
                      </Badge>
                    ),
                  },
                  {
                    key: "approval",
                    header: "Approval Policy",
                    render: (st) => (
                      <span className="text-xs text-zinc-400">
                        {st.require_approval_before_audio ? "Mandatory" : "Optional"}
                      </span>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    align: "right",
                    sortable: true,
                    sortValue: (st) => (st.is_active ? "active" : "suspended"),
                    render: (st) => (
                      <Badge variant={st.is_active ? "approved" : "failed"} dot>
                        {st.is_active ? "Active" : "Suspended"}
                      </Badge>
                    ),
                  },
                ]}
              />
            )}
          </CardContent>
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Radio Station"
        description="Provision an isolated station workspace with configurable approval rules."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createStationMutation.isPending}
              disabled={!stationName.trim() || !stationSlug.trim()}
              onClick={() => createStationMutation.mutate()}
            >
              Create Station
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Station Name"
            placeholder="Club FM Thrissur"
            value={stationName}
            onChange={(e) => setStationName(e.target.value)}
          />
          <Input
            label="Station Slug"
            placeholder="club-fm-thrissur"
            hint="Lowercase letters, numbers, and hyphens only."
            value={stationSlug}
            onChange={(e) => setStationSlug(e.target.value)}
          />
          <Select
            label="Default Language"
            value={stationLang}
            onChange={(e) => setStationLang(e.target.value as SupportedLanguage)}
            options={LANGUAGE_OPTIONS.map((l) => ({
              value: l.value,
              label: l.label,
            }))}
          />
        </div>
      </Modal>
    </div>
  );
}
