import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Headphones, Mic, Play, Plus, RefreshCw } from "lucide-react";
import {
  Alert,
  AudioPreviewCard,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Dropdown,
  InlineLoader,
  Modal,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  DeliveryMode,
  GenerationJobOut,
  ScriptDetailOut,
  ScriptSummaryOut,
  StationOut,
  VoicePresetOut,
} from "@/lib/api";
import { formatDuration, getScriptStatusMeta } from "@/lib/scriptFormat";

export function VoiceStudioPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const stationId = activeStation?.station_id;
  const initialScriptId = searchParams.get("scriptId") ?? "";

  const [synthModalOpen, setSynthModalOpen] = useState(Boolean(initialScriptId));
  const [selectedScriptId, setSelectedScriptId] = useState(initialScriptId);
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("rj_expressive");
  const [outputFormat, setOutputFormat] = useState<"mp3" | "wav">("mp3");
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0.0);
  const [broadcastNormalize, setBroadcastNormalize] = useState(true);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  const stationQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId),
  });

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId],
    queryFn: () => apiFetch<ScriptSummaryOut[]>(`/stations/${stationId}/scripts`),
    enabled: Boolean(stationId),
  });

  const selectedScriptSummary = useMemo(
    () => (scriptsQuery.data ?? []).find((s) => s.id === selectedScriptId) ?? null,
    [scriptsQuery.data, selectedScriptId]
  );

  const scriptDetailQuery = useQuery({
    queryKey: ["script", stationId, selectedScriptId],
    queryFn: () => apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedScriptId}`),
    enabled: Boolean(stationId && selectedScriptId && synthModalOpen),
  });

  const voicesQuery = useQuery({
    queryKey: ["voice-catalog", stationId, selectedScriptSummary?.language],
    queryFn: () => {
      const lang = selectedScriptSummary?.language;
      return apiFetch<VoicePresetOut[]>(
        `/stations/${stationId}/voice/catalog${lang ? `?language=${lang}` : ""}`
      );
    },
    enabled: Boolean(stationId && synthModalOpen),
  });

  const visibleVoices = useMemo(() => {
    const all = voicesQuery.data ?? [];
    const ready = all.filter((v) => v.is_configured);
    return ready.length > 0 ? ready : all;
  }, [voicesQuery.data]);

  useEffect(() => {
    if (visibleVoices.length === 0) {
      setSelectedVoiceId("");
      return;
    }
    const current = visibleVoices.find((v) => v.id === selectedVoiceId);
    if (!current || !current.is_configured) {
      const firstReady =
        visibleVoices.find((v) => v.is_configured && v.provider_key !== "local_studio") ??
        visibleVoices.find((v) => v.is_configured) ??
        visibleVoices[0];
      if (firstReady.id !== selectedVoiceId) {
        setSelectedVoiceId(firstReady.id);
      }
    }
  }, [visibleVoices, selectedVoiceId]);

  const selectedVoice = useMemo(
    () => visibleVoices.find((v) => v.id === selectedVoiceId) ?? null,
    [visibleVoices, selectedVoiceId]
  );

  const jobsQuery = useQuery({
    queryKey: ["voice-jobs", stationId],
    queryFn: () => apiFetch<GenerationJobOut[]>(`/stations/${stationId}/voice/jobs`),
    enabled: Boolean(stationId),
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      const hasPending = list.some((j) => j.status === "queued" || j.status === "processing");
      return hasPending ? 1500 : false;
    },
  });

  const activeJobQuery = useQuery({
    queryKey: ["voice-job", stationId, activeJobId],
    queryFn: () => apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/jobs/${activeJobId}`),
    enabled: Boolean(stationId && activeJobId),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === "queued" || st === "processing" ? 1200 : false;
    },
  });

  useEffect(() => {
    const st = activeJobQuery.data?.status;
    if (st === "succeeded" || st === "failed") {
      void queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] });
      void queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] });
      void queryClient.invalidateQueries({ queryKey: ["scripts", stationId] });
    }
  }, [activeJobQuery.data?.status, queryClient, stationId]);

  const generateMutation = useMutation({
    mutationFn: () => {
      if (!stationId || !selectedScriptId || !selectedVoiceId) {
        throw new Error("Select a script and voice preset");
      }
      return apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/generate`, {
        method: "POST",
        body: JSON.stringify({
          script_id: selectedScriptId,
          voice_preset_id: selectedVoiceId,
          delivery_mode: deliveryMode,
          output_format: outputFormat,
          speed,
          pitch,
          broadcast_normalize: broadcastNormalize,
          fade_ms: broadcastNormalize ? 150 : 0,
          idempotency_key: crypto.randomUUID(),
        }),
      });
    },
    onSuccess: async (job) => {
      setActiveJobId(job.id);
      setSynthModalOpen(false);
      toast({
        title: "Audio generation queued",
        description: `Processing ${job.voice_name}...`,
        variant: "info",
      });
      await queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Cannot queue audio",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) =>
      apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/jobs/${jobId}/retry`, {
        method: "POST",
      }),
    onSuccess: async (job) => {
      setActiveJobId(job.id);
      toast({ title: "Retry queued", variant: "info" });
      await queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] });
    },
  });

  const requiresApproval = stationQuery.data?.require_approval_before_audio ?? true;
  const isEligible =
    Boolean(selectedScriptSummary) &&
    (!requiresApproval ||
      selectedScriptSummary?.status === "approved" ||
      selectedScriptSummary?.status === "audio_generated");

  const caps = selectedVoice?.capabilities ?? {};

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">AI Voice Studio</h1>
          <p className="text-xs text-zinc-400">
            Synthesize Malayalam & English script revisions into broadcast-ready audio takes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/audio">
            <Button size="sm" variant="outline" leftIcon={<Headphones className="h-3.5 w-3.5" />}>
              Audio Library
            </Button>
          </Link>
          <Button
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setSynthModalOpen(true)}
          >
            Synthesize Audio
          </Button>
        </div>
      </div>

      {/* Synthesis Queue & History */}
      <Card>
        <CardHeader>
          <CardTitle>Synthesis Queue & History</CardTitle>
          <CardDescription>
            Click any completed take or its play button to preview and download audio.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0"
            data={jobsQuery.data ?? []}
            loading={jobsQuery.isLoading}
            rowKey={(j) => j.id}
            onRowClick={(j) => setActiveJobId(j.id)}
            emptyTitle="No generation jobs yet"
            emptyDescription="Synthesize an approved Malayalam or English script revision to generate broadcast audio."
            emptyAction={
              <Button
                size="sm"
                leftIcon={<Mic className="h-3.5 w-3.5" />}
                onClick={() => setSynthModalOpen(true)}
              >
                Synthesize Audio
              </Button>
            }
            columns={[
              {
                key: "voice",
                header: "Voice & Format",
                render: (j) => (
                  <div>
                    <p className="font-medium text-zinc-100">{j.voice_name}</p>
                    <p className="font-mono text-[11px] text-zinc-500">
                      {j.output_format.toUpperCase()} ·{" "}
                      {j.delivery_mode === "rj_expressive" ? "RJ Expressive" : "Standard"}
                    </p>
                  </div>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (j) => (
                  <Badge
                    variant={
                      j.status === "succeeded"
                        ? "approved"
                        : j.status === "failed"
                          ? "failed"
                          : "review"
                    }
                    dot
                  >
                    {j.status}
                  </Badge>
                ),
              },
              {
                key: "created",
                header: "Requested",
                render: (j) => (
                  <span className="text-xs text-zinc-400">
                    {new Date(j.created_at).toLocaleString()}
                  </span>
                ),
              },
              {
                key: "actions",
                header: "Actions",
                align: "right",
                render: (j) => (
                  <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {j.status === "failed" && (
                      <Button
                        size="icon"
                        variant="outline"
                        title="Retry job"
                        aria-label="Retry job"
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                        onClick={() => retryMutation.mutate(j.id)}
                      />
                    )}
                    {j.audio_asset && (
                      <Button
                        size="icon"
                        variant="secondary"
                        title="Play preview"
                        aria-label="Play preview"
                        leftIcon={<Play className="h-3.5 w-3.5" />}
                        onClick={() => setActiveJobId(j.id)}
                      />
                    )}
                  </div>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      {/* Voice Synthesis Modal */}
      <Modal
        open={synthModalOpen}
        onClose={() => setSynthModalOpen(false)}
        size="lg"
        title="Synthesize Script Audio"
        description="Select a script revision and compatible AI voice. Controls adapt to available voice features."
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              {scriptDetailQuery.data
                ? `Rev v${scriptDetailQuery.data.current_revision_number} · Est. ${formatDuration(scriptDetailQuery.data.estimated_duration_seconds)}`
                : ""}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setSynthModalOpen(false)}>
                Cancel
              </Button>
              <Button
                loading={generateMutation.isPending}
                disabled={
                  !selectedScriptId ||
                  !selectedVoiceId ||
                  !isEligible ||
                  Boolean(selectedVoice && !selectedVoice.is_configured)
                }
                leftIcon={<Mic className="h-3.5 w-3.5" />}
                onClick={() => generateMutation.mutate()}
              >
                Queue Audio Generation
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3.5">
          <Dropdown
            label="Target Script"
            searchable
            placeholder="Choose a script..."
            searchPlaceholder="Search script title..."
            value={selectedScriptId}
            onChange={setSelectedScriptId}
            options={(scriptsQuery.data ?? []).map((s) => ({
              value: s.id,
              label: s.title,
              description: `Rev v${s.current_revision_number} · ${getScriptStatusMeta(s.status).label}`,
              badge: s.language.toUpperCase(),
            }))}
          />

          {selectedScriptSummary && !isEligible && (
            <Alert
              variant="warning"
              title="Approval Required First"
              action={
                <Link to={`/scripts/${selectedScriptSummary.id}`}>
                  <Button size="sm" variant="outline">
                    Open Script
                  </Button>
                </Link>
              }
            >
              This station requires script approval before generating audio.
            </Alert>
          )}

          <Dropdown
            label="Compatible Voice Preset"
            searchable
            placeholder="Select a voice..."
            value={selectedVoiceId}
            onChange={setSelectedVoiceId}
            options={visibleVoices.map((v) => ({
              value: v.id,
              label: v.display_name,
              description: v.description || undefined,
              badge: v.gender || v.language.toUpperCase(),
            }))}
          />

          {selectedVoice && !selectedVoice.is_configured && (
            <Alert variant="info" title="Voice Configuration Required">
              This voice needs an active server API key configured in Platform Configurations.
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Delivery Mode"
              value={deliveryMode}
              onChange={(v) => setDeliveryMode(v as DeliveryMode)}
              options={[
                { value: "rj_expressive", label: "RJ Expressive" },
                { value: "standard_announcement", label: "Standard Announcement" },
              ]}
            />
            <Dropdown
              label="Audio Format"
              value={outputFormat}
              onChange={(v) => setOutputFormat(v as "mp3" | "wav")}
              options={[
                { value: "mp3", label: "MP3 (Broadcast Ready)" },
                { value: "wav", label: "WAV (Uncompressed)" },
              ]}
            />
          </div>

          {(caps.supports_speed || caps.supports_pitch) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {caps.supports_speed && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">Speaking Speed</span>
                    <span className="font-mono text-zinc-400">{speed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={caps.min_speed ?? 0.75}
                    max={caps.max_speed ?? 1.5}
                    step={0.05}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="w-full cursor-pointer accent-orange-500"
                  />
                </div>
              )}

              {caps.supports_pitch && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">Pitch Shift</span>
                    <span className="font-mono text-zinc-400">
                      {pitch > 0 ? `+${pitch}` : pitch}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={caps.min_pitch ?? -5}
                    max={caps.max_pitch ?? 5}
                    step={0.5}
                    value={pitch}
                    onChange={(e) => setPitch(Number(e.target.value))}
                    className="w-full cursor-pointer accent-orange-500"
                  />
                </div>
              )}
            </div>
          )}

          {scriptDetailQuery.data && (
            <div className="max-h-24 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#16181D] p-3">
              <p className="malayalam-text whitespace-pre-wrap text-xs text-zinc-200">
                {scriptDetailQuery.data.current_content}
              </p>
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.08] bg-[#16181D] px-3.5 py-2.5 text-xs text-zinc-200">
            <span>Broadcast Audio Polish (-16 LUFS loudness normalization & smooth fades)</span>
            <input
              type="checkbox"
              checked={broadcastNormalize}
              onChange={(e) => setBroadcastNormalize(e.target.checked)}
              className="h-4 w-4 accent-orange-500"
            />
          </label>
        </div>
      </Modal>

      {/* Audio Preview Modal */}
      <Modal
        open={Boolean(activeJobId)}
        onClose={() => setActiveJobId(null)}
        size="md"
        title={activeJobQuery.data?.audio_asset?.title || "Audio Synthesis Preview"}
        description={
          activeJobQuery.data
            ? `${activeJobQuery.data.voice_name} · ${activeJobQuery.data.output_format.toUpperCase()}`
            : "Loading audio take..."
        }
        footer={
          <Button variant="ghost" onClick={() => setActiveJobId(null)}>
            Close
          </Button>
        }
      >
        {!activeJobQuery.data ||
        activeJobQuery.data.status === "queued" ||
        activeJobQuery.data.status === "processing" ? (
          <div className="py-6">
            <InlineLoader label="Synthesizing audio in background worker..." />
          </div>
        ) : activeJobQuery.data.status === "failed" ? (
          <Alert
            variant="error"
            title="Generation Failed"
            action={
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate(activeJobQuery.data!.id)}
              >
                Retry
              </Button>
            }
          >
            {activeJobQuery.data.error_message || "TTS synthesis failed."}
          </Alert>
        ) : activeJobQuery.data.audio_asset ? (
          <AudioPreviewCard
            title={activeJobQuery.data.audio_asset.title}
            language={activeJobQuery.data.audio_asset.language}
            revisionLabel={`Rev v${activeJobQuery.data.audio_asset.revision_number}`}
            durationSeconds={activeJobQuery.data.audio_asset.duration_seconds}
            voiceName={activeJobQuery.data.audio_asset.voice_name}
            streamUrl={`/api/v1/stations/${stationId}/audio/${activeJobQuery.data.audio_asset.id}/stream`}
            onDownload={() => {
              window.location.href = `/api/v1/stations/${stationId}/audio/${activeJobQuery.data!.audio_asset!.id}/download`;
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}
