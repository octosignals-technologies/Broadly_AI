import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Building2,
  Download,
  FileText,
  HardDrive,
  Headphones,
  Shield,
  SlidersHorizontal,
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
  DataTableColumn,
  DateRangePicker,
  DateRangeValue,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  AuditEventOut,
  DailyUsagePointOut,
  PlatformAnalyticsOut,
  PlatformStationSummaryOut,
  ProviderUsageBreakdownOut,
  StationAnalyticsOut,
} from "@/lib/api";
import { formatDuration, getLanguageLabel } from "@/lib/scriptFormat";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function quotaPercent(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

export function AnalyticsPage() {
  const { user, activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isStationAdmin = activeStation?.role === "station_admin";
  const isPlatformAdmin = Boolean(user?.is_platform_admin);

  const [dateRange, setDateRange] = useState<DateRangeValue>(() =>
    createPresetDateRange(30, "Last 30 days")
  );
  const [activeTab, setActiveTab] = useState<"station" | "audit" | "platform">("station");
  const [actionFilter, setActionFilter] = useState("");

  // Superadmin quota editor modal state
  const [editQuotaStation, setEditQuotaStation] = useState<PlatformStationSummaryOut | null>(null);
  const [aiLimit, setAiLimit] = useState("500");
  const [ttsSecondsLimit, setTtsSecondsLimit] = useState("14400");
  const [enforceQuotas, setEnforceQuotas] = useState(true);

  const analyticsQuery = useQuery({
    queryKey: ["station-analytics", stationId, dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      apiFetch<StationAnalyticsOut>(
        `/stations/${stationId}/analytics?start_date=${dateRange.startDate}&end_date=${dateRange.endDate}`
      ),
    enabled: Boolean(stationId),
  });

  const stationAuditQuery = useQuery({
    queryKey: ["station-audit", stationId, actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "60" });
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      return apiFetch<AuditEventOut[]>(`/stations/${stationId}/audit-events?${params}`);
    },
    enabled: Boolean(stationId && isStationAdmin && activeTab === "audit"),
  });

  const platformAnalyticsQuery = useQuery({
    queryKey: ["platform-analytics", dateRange.startDate, dateRange.endDate],
    queryFn: () =>
      apiFetch<PlatformAnalyticsOut>(
        `/admin/analytics?start_date=${dateRange.startDate}&end_date=${dateRange.endDate}`
      ),
    enabled: Boolean(isPlatformAdmin && activeTab === "platform"),
  });

  const platformAuditQuery = useQuery({
    queryKey: ["platform-audit", actionFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "80" });
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      return apiFetch<AuditEventOut[]>(`/admin/audit-events?${params}`);
    },
    enabled: Boolean(isPlatformAdmin && activeTab === "platform"),
  });

  const updateQuotaMutation = useMutation({
    mutationFn: () => {
      if (!editQuotaStation) throw new Error("No station selected");
      return apiFetch<PlatformStationSummaryOut>(
        `/admin/stations/${editQuotaStation.station_id}/quotas`,
        {
          method: "PATCH",
          body: JSON.stringify({
            monthly_ai_requests_limit: Number(aiLimit) || 500,
            monthly_tts_seconds_limit: Number(ttsSecondsLimit) || 14400,
            enforce_quotas: enforceQuotas,
          }),
        }
      );
    },
    onSuccess: async (updated) => {
      toast({
        title: "Station quotas updated",
        description: `${updated.station_name} limits saved.`,
        variant: "success",
      });
      setEditQuotaStation(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["platform-analytics"] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics"] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Quota update failed",
        description: err instanceof ApiError ? err.message : "Unable to save quotas",
        variant: "error",
      });
    },
  });

  const openQuotaModal = (st: PlatformStationSummaryOut) => {
    setEditQuotaStation(st);
    setAiLimit(String(st.monthly_ai_requests_limit));
    setTtsSecondsLimit(String(st.monthly_tts_seconds_limit));
    setEnforceQuotas(st.enforce_quotas);
  };

  const data = analyticsQuery.data;
  const aiPct = data
    ? quotaPercent(data.quota.ai_requests_used_month, data.quota.monthly_ai_requests_limit)
    : 0;
  const ttsPct = data
    ? quotaPercent(data.quota.tts_seconds_used_month, data.quota.monthly_tts_seconds_limit)
    : 0;

  const providerColumns: DataTableColumn<ProviderUsageBreakdownOut>[] = [
    {
      key: "provider",
      header: "Provider",
      render: (r) => <span className="font-medium text-zinc-100">{r.provider}</span>,
    },
    {
      key: "operation_type",
      header: "Operation",
      render: (r) => <Badge variant="neutral">{r.operation_type.replace("_", " ")}</Badge>,
    },
    {
      key: "calls",
      header: "Calls",
      render: (r) => <span className="tabular-nums text-zinc-200">{r.calls}</span>,
    },
    {
      key: "failed_calls",
      header: "Failed",
      render: (r) =>
        r.failed_calls > 0 ? (
          <Badge variant="failed">{r.failed_calls}</Badge>
        ) : (
          <span className="text-xs text-zinc-500">0</span>
        ),
    },
    {
      key: "units",
      header: "Input / Output Units",
      render: (r) => (
        <span className="font-mono text-xs text-zinc-400">
          {r.total_input_units.toLocaleString()} / {r.total_output_units.toLocaleString()}
        </span>
      ),
    },
  ];

  const trendColumns: DataTableColumn<DailyUsagePointOut>[] = [
    {
      key: "day",
      header: "Date (UTC)",
      sortable: true,
      sortValue: (r) => r.day,
      render: (r) => <span className="font-mono text-xs text-zinc-200">{r.day}</span>,
    },
    {
      key: "ai_requests",
      header: "AI Requests",
      sortable: true,
      sortValue: (r) => r.ai_requests,
      render: (r) => <span className="tabular-nums text-zinc-200">{r.ai_requests}</span>,
    },
    {
      key: "tts_jobs",
      header: "Audio Jobs",
      sortable: true,
      sortValue: (r) => r.tts_jobs,
      render: (r) => <span className="tabular-nums text-zinc-200">{r.tts_jobs}</span>,
    },
    {
      key: "tts_seconds",
      header: "Audio Synthesized",
      sortable: true,
      sortValue: (r) => r.tts_seconds,
      render: (r) => (
        <span className="font-mono text-xs text-orange-300">{formatDuration(r.tts_seconds)}</span>
      ),
    },
  ];

  const auditColumns: DataTableColumn<AuditEventOut>[] = [
    {
      key: "created_at",
      header: "Timestamp",
      render: (ev) => (
        <span className="font-mono text-[11px] text-zinc-400">
          {new Date(ev.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (ev) => <Badge variant="brand">{ev.action}</Badge>,
    },
    {
      key: "actor",
      header: "Actor",
      render: (ev) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-zinc-200">
            {ev.actor_name || "System"}
          </p>
          {ev.actor_email && (
            <p className="truncate text-[11px] text-zinc-500">{ev.actor_email}</p>
          )}
        </div>
      ),
    },
    {
      key: "resource",
      header: "Resource",
      render: (ev) => (
        <span className="font-mono text-xs text-zinc-400">
          {ev.resource_type}
          {ev.resource_id ? ` · ${ev.resource_id.slice(0, 8)}` : ""}
        </span>
      ),
    },
  ];

  const platformStationColumns: DataTableColumn<PlatformStationSummaryOut>[] = [
    {
      key: "station_name",
      header: "Station",
      render: (st) => (
        <div>
          <p className="font-medium text-zinc-100">{st.station_name}</p>
          <p className="font-mono text-[11px] text-zinc-500">{st.slug}</p>
        </div>
      ),
    },
    {
      key: "counts",
      header: "Scripts / Audio",
      render: (st) => (
        <span className="text-xs text-zinc-300">
          {st.scripts_count} scripts · {st.audio_assets_count} takes
        </span>
      ),
    },
    {
      key: "storage",
      header: "Media Size",
      render: (st) => (
        <span className="font-mono text-xs text-zinc-300">
          {formatBytes(st.total_storage_bytes)}
        </span>
      ),
    },
    {
      key: "quota",
      header: "Monthly Usage / Quota",
      render: (st) => (
        <div className="space-y-0.5 text-xs">
          <p className="text-zinc-200">
            AI: {st.ai_requests_month}/{st.monthly_ai_requests_limit}
          </p>
          <p className="text-zinc-400">
            TTS: {formatDuration(st.tts_seconds_month)}/{formatDuration(st.monthly_tts_seconds_limit)}
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Policy",
      align: "right",
      render: (st) => (
        <div className="flex items-center justify-end gap-2">
          <Badge variant={st.enforce_quotas ? "approved" : "neutral"}>
            {st.enforce_quotas ? "Enforced" : "Soft"}
          </Badge>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<SlidersHorizontal className="h-3 w-3" />}
            onClick={() => openQuotaModal(st)}
          >
            Quota
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Analytics, Quotas & Audit
          </h1>
          <p className="text-xs text-zinc-400">
            Track Malayalam & English output, storage footprint, monthly quotas, and audit history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker value={dateRange} onChange={setDateRange} size="sm" />
          {stationId && (
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => {
                window.location.href = `/api/v1/stations/${stationId}/usage/export?start_date=${dateRange.startDate}&end_date=${dateRange.endDate}`;
              }}
            >
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        <Button
          size="sm"
          variant={activeTab === "station" ? "primary" : "ghost"}
          leftIcon={<BarChart3 className="h-3.5 w-3.5" />}
          onClick={() => setActiveTab("station")}
        >
          Station Usage
        </Button>
        {isStationAdmin && (
          <Button
            size="sm"
            variant={activeTab === "audit" ? "primary" : "ghost"}
            leftIcon={<Shield className="h-3.5 w-3.5" />}
            onClick={() => setActiveTab("audit")}
          >
            Station Audit Log
          </Button>
        )}
        {isPlatformAdmin && (
          <Button
            size="sm"
            variant={activeTab === "platform" ? "primary" : "ghost"}
            leftIcon={<Building2 className="h-3.5 w-3.5" />}
            onClick={() => setActiveTab("platform")}
          >
            Platform & Quotas
          </Button>
        )}
      </div>

      {activeTab === "station" && (
        <div className="space-y-5">
          {(aiPct >= 80 || ttsPct >= 80) && (
            <Alert variant="warning" title="Monthly Quota Approaching Limit">
              Your station has used {aiPct}% of monthly AI script requests and {ttsPct}% of monthly
              TTS audio duration.
            </Alert>
          )}

          {analyticsQuery.isLoading || !data ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardContent className="space-y-1.5 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Scripts</span>
                      <FileText className="h-3.5 w-3.5 text-orange-400" />
                    </div>
                    <p className="text-2xl font-semibold text-zinc-100">{data.total_scripts}</p>
                    <p className="text-[11px] text-zinc-500">
                      {data.approved_scripts} approved / audio-ready
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="space-y-1.5 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Generated Audio</span>
                      <Headphones className="h-3.5 w-3.5 text-orange-400" />
                    </div>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {data.total_audio_assets}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Runtime {formatDuration(data.total_audio_duration_seconds)} ·{" "}
                      {formatBytes(data.total_storage_bytes)}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="space-y-1.5 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>AI Operations ({data.window_days}d)</span>
                      <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                    </div>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {data.ai_requests_in_window}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Drafts & transformations recorded
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="space-y-1.5 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>TTS Jobs ({data.window_days}d)</span>
                      <Activity className="h-3.5 w-3.5 text-orange-400" />
                    </div>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {data.tts_jobs_succeeded_in_window}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {data.tts_jobs_failed_in_window} failed jobs in window
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Monthly Quota + Language Split */}
              <div className="grid gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>Monthly Quota Utilization</CardTitle>
                    <CardDescription>
                      {data.quota.enforce_quotas
                        ? "Hard limits enforced before queueing new AI or TTS work."
                        : "Soft monitoring enabled (quota blocks paused by Platform Admin)."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">AI Script Generations</span>
                        <span className="font-mono text-zinc-200">
                          {data.quota.ai_requests_used_month} /{" "}
                          {data.quota.monthly_ai_requests_limit} ({aiPct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-orange-500 transition-all"
                          style={{ width: `${aiPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">TTS Synthesized Audio Duration</span>
                        <span className="font-mono text-zinc-200">
                          {formatDuration(data.quota.tts_seconds_used_month)} /{" "}
                          {formatDuration(data.quota.monthly_tts_seconds_limit)} ({ttsPct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${ttsPct}%` }}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>Output by Language</CardTitle>
                    <CardDescription>
                      Active scripts, audio inventory, and AI requests across Malayalam, Tamil & English.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3 sm:grid-cols-3">
                    {data.by_language.map((langRow) => (
                      <div
                        key={langRow.language}
                        className="rounded-xl border border-white/[0.07] bg-[#16181D] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {getLanguageLabel(langRow.language, true)}
                          </span>
                          <Badge variant={langRow.language === "en" ? "neutral" : "brand"}>
                            {langRow.language.toUpperCase()}
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-400">
                          {langRow.scripts_count} scripts · {langRow.audio_assets_count} audio takes
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          Audio: {formatDuration(langRow.audio_duration_seconds)} · AI calls:{" "}
                          {langRow.ai_requests}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>

              {/* Provider Breakdown & Daily Activity */}
              <div className="grid gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>Provider Consumption</CardTitle>
                    <CardDescription>API calls & unit volume per provider.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <DataTable
                      className="rounded-none border-0"
                      columns={providerColumns}
                      data={data.by_provider}
                      rowKey={(r) => `${r.provider}-${r.operation_type}`}
                      emptyTitle="No AI or TTS usage recorded in this window."
                    />
                  </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                  <CardHeader>
                    <CardTitle>Daily Activity Trend</CardTitle>
                    <CardDescription>Daily AI generations & synthesized audio.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <DataTable
                      className="rounded-none border-0"
                      columns={trendColumns}
                      data={data.daily_trend}
                      rowKey={(r) => r.day}
                      emptyTitle="No daily activity in selected period."
                    />
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "audit" && isStationAdmin && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Station Audit Log</CardTitle>
              <CardDescription>
                Immutable security and workflow event history scoped to this station.
              </CardDescription>
            </div>
            <div className="w-64">
              <Input
                placeholder="Filter by action (e.g. script, voice)..."
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              className="rounded-none border-0"
              columns={auditColumns}
              data={stationAuditQuery.data ?? []}
              loading={stationAuditQuery.isLoading}
              rowKey={(ev) => ev.id}
              emptyTitle="No audit events match your filter."
            />
          </CardContent>
        </Card>
      )}

      {activeTab === "platform" && isPlatformAdmin && (
        <div className="space-y-5">
          {platformAnalyticsQuery.isLoading || !platformAnalyticsQuery.data ? (
            <Skeleton className="h-44 w-full" />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardContent className="space-y-1 p-4">
                    <p className="text-xs text-zinc-400">Stations & Users</p>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {platformAnalyticsQuery.data.total_stations}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {platformAnalyticsQuery.data.active_users} active users platform-wide
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="space-y-1 p-4">
                    <p className="text-xs text-zinc-400">Platform Content</p>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {platformAnalyticsQuery.data.total_scripts} scripts
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {platformAnalyticsQuery.data.total_audio_assets} audio assets
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="space-y-1 p-4">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Media Volume Used</span>
                      <HardDrive className="h-3.5 w-3.5 text-orange-400" />
                    </div>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {formatBytes(platformAnalyticsQuery.data.total_storage_bytes)}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Total runtime{" "}
                      {formatDuration(platformAnalyticsQuery.data.total_audio_duration_seconds)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="space-y-1 p-4">
                    <p className="text-xs text-zinc-400">
                      Window Activity ({platformAnalyticsQuery.data.window_days}d)
                    </p>
                    <p className="text-2xl font-semibold text-zinc-100">
                      {platformAnalyticsQuery.data.ai_requests_in_window} AI
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {platformAnalyticsQuery.data.tts_jobs_in_window} TTS synthesis jobs
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Station Inventory & Monthly Quotas</CardTitle>
                  <CardDescription>
                    Monitor tenant storage and adjust monthly AI/TTS quota caps.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <DataTable
                    className="rounded-none border-0"
                    columns={platformStationColumns}
                    data={platformAnalyticsQuery.data.stations}
                    rowKey={(st) => st.station_id}
                    emptyTitle="No stations provisioned."
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle>Platform Audit Trail</CardTitle>
                    <CardDescription>Recent cross-tenant administrative and studio events.</CardDescription>
                  </div>
                  <div className="w-64">
                    <Input
                      placeholder="Filter action (e.g. admin, station)..."
                      value={actionFilter}
                      onChange={(e) => setActionFilter(e.target.value)}
                    />
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  {(platformAuditQuery.data ?? []).length === 0 && !platformAuditQuery.isLoading ? (
                    <div className="p-5">
                      <EmptyState
                        icon={<Shield className="h-5 w-5 text-orange-400" />}
                        title="No audit records matched"
                        description="Administrative and studio actions appear here automatically."
                      />
                    </div>
                  ) : (
                    <DataTable
                      className="rounded-none border-0"
                      columns={auditColumns}
                      data={platformAuditQuery.data ?? []}
                      loading={platformAuditQuery.isLoading}
                      rowKey={(ev) => ev.id}
                    />
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Superadmin Station Quota Editor Modal */}
      <Modal
        open={Boolean(editQuotaStation)}
        onClose={() => setEditQuotaStation(null)}
        title={`Edit Quotas · ${editQuotaStation?.station_name ?? ""}`}
        description="Configure monthly AI generation and TTS audio limits for this tenant."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditQuotaStation(null)}>
              Cancel
            </Button>
            <Button
              loading={updateQuotaMutation.isPending}
              onClick={() => updateQuotaMutation.mutate()}
            >
              Save Quotas
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="Monthly AI Script Requests Limit"
            type="number"
            min={10}
            max={100000}
            value={aiLimit}
            onChange={(e) => setAiLimit(e.target.value)}
          />
          <Input
            label="Monthly TTS Audio Duration Limit (seconds)"
            type="number"
            min={60}
            max={3600000}
            hint="Example: 14400 = 4 hours of generated audio per month."
            value={ttsSecondsLimit}
            onChange={(e) => setTtsSecondsLimit(e.target.value)}
          />
          <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#16181D] px-3.5 py-2.5 text-xs text-zinc-200 cursor-pointer">
            <span>Enforce hard quota limits (HTTP 429 when exceeded)</span>
            <input
              type="checkbox"
              checked={enforceQuotas}
              onChange={(e) => setEnforceQuotas(e.target.checked)}
              className="h-4 w-4 accent-orange-500"
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}
