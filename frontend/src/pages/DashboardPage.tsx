import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Eraser, Plus, ShieldCheck, Sparkles } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Dropdown,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch, ApiError, HealthResponse, StationOut } from "@/lib/api";
import { estimateReadingDurationSeconds, normalizeScriptText } from "@/lib/malayalam";

const SAMPLE_SCRIPTS = {
  ml: "നമസ്കാരം കൊച്ചി! ഇന്നത്തെ മോർണിംഗ് ഡ്രൈവിലേക്ക് എല്ലാവർക്കും സ്വാഗതം. നല്ലൊരു മഴക്കാല പ്രഭാതത്തിൽ നമുക്ക് പുതിയ വിശേഷങ്ങളിലേക്ക് കടക്കാം.",
  en: "Good morning Kochi! You're tuned into Morning Drive on 98.3 FM. Stay with us for live traffic updates and your favorite hits coming up next.",
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function DashboardPage() {
  const { user, activeStation, refreshMe } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [stationName, setStationName] = useState("");
  const [stationSlug, setStationSlug] = useState("");
  const [stationLang, setStationLang] = useState<"ml" | "en">("ml");

  const [scratchLang, setScratchLang] = useState<"ml" | "en">("ml");
  const [scratchText, setScratchText] = useState(SAMPLE_SCRIPTS.ml);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/health"),
  });

  const activeStationDetailQuery = useQuery({
    queryKey: ["station", activeStation?.station_id],
    queryFn: () => apiFetch<StationOut>(`/stations/${activeStation!.station_id}`),
    enabled: Boolean(activeStation?.station_id),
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
      apiFetch<StationOut>(`/stations/${activeStation!.station_id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      toast({ title: "Station policy updated", variant: "success" });
      await queryClient.invalidateQueries({ queryKey: ["station", activeStation?.station_id] });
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

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Page Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Station Workspace
          </h1>
          <p className="text-xs text-zinc-400">
            Broadcast availability, Malayalam & English script timing, and station governance.
          </p>
        </div>
        {user?.is_platform_admin && (
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>
            New Station
          </Button>
        )}
      </div>

      {/* Unified Horizontal Status Strip */}
      <Card>
        <div className="grid divide-y divide-white/[0.06] md:grid-cols-3 md:divide-x md:divide-y-0">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-zinc-400">System Health</p>
            {healthQuery.isLoading ? (
              <Skeleton className="mt-1.5 h-4 w-24" />
            ) : (
              <p className="mt-1 flex items-center gap-2 text-sm font-medium text-zinc-100">
                <span
                  className={`h-2 w-2 rounded-full ${
                    healthQuery.data?.status === "ok" ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                {healthQuery.data?.status === "ok" ? "All Services Operational" : "Degraded"}
              </p>
            )}
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-zinc-400">Active Station</p>
            <p className="mt-1 truncate text-sm font-medium text-zinc-100">
              {activeStation ? activeStation.station_name : "Unassigned"}
            </p>
            {activeStation && (
              <p className="text-[11px] text-zinc-500">
                Role: <span className="capitalize">{activeStation.role.replace("_", " ")}</span>
              </p>
            )}
          </div>

          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium text-zinc-400">Broadcast Languages</p>
            <p className="mt-1 text-sm font-medium text-zinc-100">Malayalam & English</p>
            <p className="text-[11px] text-zinc-500">Unicode NFC normalized</p>
          </div>
        </div>
      </Card>

      {/* Main Workspace Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Script Timing & Pace Check</CardTitle>
              <CardDescription>
                Calibrated on-air read duration for Malayalam and English radio segments.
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
                  onChange={(val) => setScratchLang(val as "ml" | "en")}
                  options={[
                    { value: "ml", label: "Malayalam (മലയാളം)", badge: "ML" },
                    { value: "en", label: "English", badge: "EN" },
                  ]}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  onClick={() => setScratchText(SAMPLE_SCRIPTS[scratchLang])}
                >
                  Load {scratchLang === "ml" ? "Malayalam" : "English"} Sample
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
              rows={5}
              placeholder="Paste or type your Malayalam / English radio segment here..."
              value={scratchText}
              onChange={(e) => setScratchText(e.target.value)}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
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
                    {activeStationDetailQuery.data.default_language === "ml" ? "Malayalam" : "English"}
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
                        {st.default_language === "ml" ? "Malayalam" : "English"}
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
            onChange={(e) => setStationLang(e.target.value as "ml" | "en")}
            options={[
              { value: "ml", label: "Malayalam (Primary)" },
              { value: "en", label: "English" },
            ]}
          />
        </div>
      </Modal>
    </div>
  );
}
