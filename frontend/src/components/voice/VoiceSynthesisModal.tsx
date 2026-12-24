import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Headphones, Mic, RefreshCw, Send, Square, Volume2 } from "lucide-react";
import {
  Alert,
  AudioPreviewCard,
  Button,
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
import { formatDuration, getScriptStatusMeta, getTtsProviderLabel } from "@/lib/scriptFormat";
import { useVoiceSamplePlayer } from "@/lib/useVoiceSamplePlayer";

export interface VoiceSynthesisModalProps {
  open: boolean;
  onClose: () => void;
  initialScriptId?: string;
  initialScriptIds?: string[];
  allowScriptSwitch?: boolean;
  inlinePreview?: boolean;
  onJobQueued?: (job: GenerationJobOut) => void;
  onCompleted?: (job: GenerationJobOut) => void;
}

export function VoiceSynthesisModal({
  open,
  onClose,
  initialScriptId = "",
  initialScriptIds,
  allowScriptSwitch = false,
  inlinePreview = true,
  onJobQueued,
  onCompleted,
}: VoiceSynthesisModalProps) {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isReviewer =
    activeStation?.role === "station_admin" || activeStation?.role === "reviewer";

  const [selectedScriptId, setSelectedScriptId] = useState(initialScriptId);
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("rj_expressive");
  const [outputFormat, setOutputFormat] = useState<"mp3" | "wav">("wav");
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0.0);
  const [broadcastNormalize, setBroadcastNormalize] = useState(true);
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);

  const batchIds = useMemo(
    () => (initialScriptIds && initialScriptIds.length > 0 ? initialScriptIds : []),
    [initialScriptIds]
  );
  const isBatchMode = batchIds.length > 1;
  const targetScriptIds = useMemo(
    () => (batchIds.length > 0 ? batchIds : selectedScriptId ? [selectedScriptId] : []),
    [batchIds, selectedScriptId]
  );
  const primaryScriptId = targetScriptIds[0] ?? "";

  const {
    loadingKey: sampleLoadingKey,
    playingKey: samplePlayingKey,
    toggleSample,
    stopSample,
  } = useVoiceSamplePlayer();

  useEffect(() => {
    if (open) {
      setSelectedScriptId(initialScriptIds?.[0] ?? initialScriptId);
      setActiveJobIds([]);
    } else {
      stopSample();
    }
  }, [open, initialScriptId, initialScriptIds, stopSample]);

  const stationQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId && open),
  });

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId],
    queryFn: () => apiFetch<ScriptSummaryOut[]>(`/stations/${stationId}/scripts`),
    enabled: Boolean(stationId && open && allowScriptSwitch && !isBatchMode),
  });

  const scriptDetailQuery = useQuery({
    queryKey: ["script", stationId, primaryScriptId],
    queryFn: () => apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${primaryScriptId}`),
    enabled: Boolean(stationId && primaryScriptId && open),
  });

  const voicesQuery = useQuery({
    queryKey: ["voice-catalog", stationId, scriptDetailQuery.data?.language],
    queryFn: () => {
      const lang = scriptDetailQuery.data?.language;
      return apiFetch<VoicePresetOut[]>(
        `/stations/${stationId}/voice/catalog${lang ? `?language=${lang}` : ""}`
      );
    },
    enabled: Boolean(stationId && open && (!primaryScriptId || scriptDetailQuery.data)),
  });

  const configuredVoices = useMemo(
    () => (voicesQuery.data ?? []).filter((v) => v.is_configured),
    [voicesQuery.data]
  );

  const visibleVoices = configuredVoices;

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

  const activeJobsQuery = useQuery({
    queryKey: ["voice-jobs-modal", stationId, activeJobIds],
    queryFn: () =>
      Promise.all(
        activeJobIds.map((id) =>
          apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/jobs/${id}`)
        )
      ),
    enabled: Boolean(stationId && activeJobIds.length > 0 && open && inlinePreview),
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      if (list.length < activeJobIds.length) return 1200;
      const pending = list.some((j) => j.status === "queued" || j.status === "processing");
      return pending ? 1200 : false;
    },
  });

  useEffect(() => {
    const jobs = activeJobsQuery.data ?? [];
    if (jobs.length === 0) return;
    const anyDone = jobs.some((j) => j.status === "succeeded" || j.status === "failed");
    if (anyDone) {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, primaryScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["script-audio", stationId, primaryScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
      ]);
      const allSucceeded = jobs.every((j) => j.status === "succeeded");
      if (allSucceeded) {
        onCompleted?.(jobs[0]);
      }
    }
  }, [activeJobsQuery.data, queryClient, stationId, primaryScriptId, onCompleted]);

  const queueSynthesisForScript = (targetId: string) => {
    if (!stationId || !targetId || !selectedVoiceId) {
      throw new Error("Select a script and voice preset");
    }
    return apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/generate`, {
      method: "POST",
      body: JSON.stringify({
        script_id: targetId,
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
  };

  const generateMutation = useMutation({
    mutationFn: async (approveFirst: boolean) => {
      if (!stationId || targetScriptIds.length === 0) throw new Error("Missing script context");
      const queuedJobs: GenerationJobOut[] = [];
      for (const sid of targetScriptIds) {
        if (approveFirst) {
          const detail = await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${sid}`);
          if (detail.status !== "approved" && detail.status !== "audio_generated") {
            await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${sid}/review`, {
              method: "POST",
              body: JSON.stringify({ decision: "approve", comment: null }),
            });
          }
        }
        const job = await queueSynthesisForScript(sid);
        queuedJobs.push(job);
      }
      return queuedJobs;
    },
    onSuccess: async (jobs, approveFirst) => {
      const countLabel = jobs.length > 1 ? `${jobs.length} audio recordings` : jobs[0]?.voice_name ?? "audio";
      toast({
        title: approveFirst ? `Approved & queued ${countLabel}` : `Queued ${countLabel}`,
        description:
          jobs.length > 1
            ? "Creating each continuous part in sequence..."
            : `Processing ${jobs[0]?.voice_name ?? "voice"}...`,
        variant: "info",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, primaryScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
      if (inlinePreview) {
        setActiveJobIds(jobs.map((j) => j.id));
      } else if (jobs[0]) {
        onJobQueued?.(jobs[0]);
      }
    },
    onError: (err) => {
      toast({
        title: "Cannot queue audio",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const submitForReviewMutation = useMutation({
    mutationFn: async () => {
      for (const sid of targetScriptIds) {
        await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${sid}/submit`, {
          method: "POST",
          body: JSON.stringify({ note: null }),
        });
      }
    },
    onSuccess: async () => {
      toast({
        title: "Submitted for review",
        description:
          targetScriptIds.length > 1
            ? `${targetScriptIds.length} continuous scripts sent to the review queue.`
            : `"${scriptDetailQuery.data?.title ?? "Script"}" sent to the review queue.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, primaryScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Submit failed",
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
    onSuccess: async () => {
      toast({ title: "Retry queued", variant: "info" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["voice-jobs-modal", stationId] }),
      ]);
    },
  });

  const script = scriptDetailQuery.data;
  const requiresApproval = stationQuery.data?.require_approval_before_audio ?? true;
  const isApprovedStage =
    script?.status === "approved" || script?.status === "audio_generated";
  const needsApproval = Boolean(script) && requiresApproval && !isApprovedStage;
  const canApproveAndQueue = needsApproval && isReviewer;
  const canQueueDirectly = Boolean(script) && (!requiresApproval || isApprovedStage);
  const caps = selectedVoice?.capabilities ?? {};
  const hasActiveJobs = activeJobIds.length > 0;
  const activeJobs = activeJobsQuery.data ?? [];
  const primaryJob = activeJobs[0];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={hasActiveJobs ? (activeJobIds.length > 1 ? "lg" : "md") : "lg"}
      title={
        hasActiveJobs
          ? activeJobIds.length > 1
            ? `Continuous Series Audio (${activeJobs.filter((j) => j.status === "succeeded").length}/${activeJobIds.length} Ready)`
            : primaryJob?.audio_asset?.title || "Audio Preview"
          : isBatchMode
            ? `Create ${targetScriptIds.length} Continuous Audios`
            : "Create Voice Audio"
      }
      description={
        hasActiveJobs
          ? primaryJob
            ? `${primaryJob.voice_name} · ${primaryJob.output_format.toUpperCase()}`
            : "Creating your audio..."
          : isBatchMode
            ? `Choose one consistent voice & style to generate ${targetScriptIds.length} separate continuation recordings.`
            : "Choose a voice and adjust speed or tone for your script."
      }
      footer={
        hasActiveJobs ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setActiveJobIds([])}
            >
              Create Another Version
            </Button>
            <div className="flex items-center gap-2">
              <Link to="/audio" onClick={onClose}>
                <Button size="sm" variant="secondary" leftIcon={<Headphones className="h-3.5 w-3.5" />}>
                  Audio Library
                </Button>
              </Link>
              <Button variant="ghost" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              {isBatchMode
                ? `${targetScriptIds.length} linked scripts ready`
                : script
                  ? `Version v${script.current_revision_number} · Read time ${formatDuration(script.estimated_duration_seconds)}`
                  : ""}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              {canApproveAndQueue ? (
                <Button
                  loading={generateMutation.isPending}
                  disabled={targetScriptIds.length === 0 || !selectedVoiceId || Boolean(selectedVoice && !selectedVoice.is_configured)}
                  leftIcon={<Check className="h-3.5 w-3.5" />}
                  onClick={() => generateMutation.mutate(true)}
                >
                  {isBatchMode ? `Approve & Create ${targetScriptIds.length} Audios` : "Approve & Create Audio"}
                </Button>
              ) : (
                <Button
                  loading={generateMutation.isPending}
                  disabled={
                    targetScriptIds.length === 0 ||
                    !selectedVoiceId ||
                    !canQueueDirectly ||
                    Boolean(selectedVoice && !selectedVoice.is_configured)
                  }
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  onClick={() => generateMutation.mutate(false)}
                >
                  {isBatchMode ? `Generate ${targetScriptIds.length} Audios` : "Generate Audio"}
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {hasActiveJobs ? (
        activeJobIds.length === 1 ? (
          !primaryJob ||
          primaryJob.status === "queued" ||
          primaryJob.status === "processing" ? (
            <div className="py-6">
              <InlineLoader label="Creating your voice recording..." />
            </div>
          ) : primaryJob.status === "failed" ? (
            <Alert
              variant="error"
              title="Could Not Create Audio"
              action={
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  loading={retryMutation.isPending}
                  onClick={() => retryMutation.mutate(primaryJob.id)}
                >
                  Try Again
                </Button>
              }
            >
              {primaryJob.error_message || "Voice generation failed. Please try again."}
            </Alert>
          ) : primaryJob.audio_asset ? (
            <AudioPreviewCard
              autoPlay
              title={primaryJob.audio_asset.title}
              language={primaryJob.audio_asset.language}
              revisionLabel={`Version v${primaryJob.audio_asset.revision_number}`}
              durationSeconds={primaryJob.audio_asset.duration_seconds}
              voiceName={primaryJob.audio_asset.voice_name}
              streamUrl={`/api/v1/stations/${stationId}/audio/${primaryJob.audio_asset.id}/stream`}
              onDownload={() => {
                window.location.href = `/api/v1/stations/${stationId}/audio/${primaryJob.audio_asset!.id}/download`;
              }}
            />
          ) : null
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {activeJobIds.map((jid, idx) => {
              const job = activeJobs.find((j) => j.id === jid);
              if (!job || job.status === "queued" || job.status === "processing") {
                return (
                  <div
                    key={jid}
                    className="rounded-xl border border-white/[0.07] bg-[#16181D] p-4"
                  >
                    <InlineLoader label={`Part ${idx + 1} of ${activeJobIds.length}: creating audio...`} />
                  </div>
                );
              }
              if (job.status === "failed") {
                return (
                  <Alert
                    key={jid}
                    variant="error"
                    title={`Part ${idx + 1} Failed`}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                        loading={retryMutation.isPending}
                        onClick={() => retryMutation.mutate(job.id)}
                      >
                        Retry
                      </Button>
                    }
                  >
                    {job.error_message || "Voice generation failed."}
                  </Alert>
                );
              }
              return job.audio_asset ? (
                <AudioPreviewCard
                  key={jid}
                  title={job.audio_asset.title}
                  language={job.audio_asset.language}
                  revisionLabel={`Part ${idx + 1}/${activeJobIds.length} · v${job.audio_asset.revision_number}`}
                  durationSeconds={job.audio_asset.duration_seconds}
                  voiceName={job.audio_asset.voice_name}
                  streamUrl={`/api/v1/stations/${stationId}/audio/${job.audio_asset.id}/stream`}
                  onDownload={() => {
                    window.location.href = `/api/v1/stations/${stationId}/audio/${job.audio_asset!.id}/download`;
                  }}
                />
              ) : null;
            })}
          </div>
        )
      ) : (
        <div className="space-y-3.5">
          {allowScriptSwitch && !isBatchMode ? (
            <Dropdown
              label="Choose Script"
              searchable
              placeholder="Choose a script..."
              searchPlaceholder="Search script title..."
              value={selectedScriptId}
              onChange={setSelectedScriptId}
              options={(scriptsQuery.data ?? []).map((s) => ({
                value: s.id,
                label: s.title,
                description: `Version v${s.current_revision_number} · ${getScriptStatusMeta(s.status).label}`,
                badge: s.language.toUpperCase(),
              }))}
            />
          ) : (
            script && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#16181D] px-3.5 py-2.5 text-xs">
                <span className="malayalam-text truncate font-medium text-zinc-100">
                  {isBatchMode
                    ? `${script.title.replace(/\s*—\s*Part\s+\d+\/\d+$/i, "")} (${targetScriptIds.length} Continuous Parts)`
                    : script.title}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-zinc-400">
                  {script.language.toUpperCase()} ·{" "}
                  {isBatchMode
                    ? `${targetScriptIds.length} parts`
                    : getScriptStatusMeta(script.status).label}
                </span>
              </div>
            )
          )}

          {needsApproval && !isReviewer && script && (
            <Alert
              variant="warning"
              title="Approval Needed First"
              action={
                <div className="flex items-center gap-1.5">
                  {["draft", "changes_requested", "rejected"].includes(script.status) && (
                    <Button
                      size="sm"
                      leftIcon={<Send className="h-3 w-3" />}
                      loading={submitForReviewMutation.isPending}
                      onClick={() => submitForReviewMutation.mutate()}
                    >
                      Submit Now
                    </Button>
                  )}
                  <Link to={`/scripts/${script.id}`} onClick={onClose}>
                    <Button size="sm" variant="outline">
                      Open Script
                    </Button>
                  </Link>
                </div>
              }
            >
              This station requires a reviewer to approve the script before creating audio.
            </Alert>
          )}

          {canApproveAndQueue && (
            <Alert variant="info" title="Quick Approval Enabled">
              This script is currently <strong>{getScriptStatusMeta(script!.status).label}</strong>.
              Clicking <strong>Approve & Create Audio</strong> approves Version v
              {script!.current_revision_number} and starts creating audio right away.
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-10">
              <Dropdown
                label="Voice"
                searchable
                placeholder="Select a voice..."
                value={selectedVoiceId}
                onChange={(val) => {
                  stopSample();
                  setSelectedVoiceId(val);
                }}
                options={visibleVoices.map((v) => ({
                  value: v.id,
                  label: v.display_name,
                  description: v.description || getTtsProviderLabel(v.provider_key),
                  badge: v.gender || v.language.toUpperCase(),
                }))}
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                type="button"
                variant={samplePlayingKey === selectedVoiceId ? "primary" : "secondary"}
                className="w-full"
                disabled={!selectedVoiceId || Boolean(selectedVoice && !selectedVoice.is_configured)}
                loading={sampleLoadingKey === selectedVoiceId}
                leftIcon={
                  samplePlayingKey === selectedVoiceId ? (
                    <Square className="h-3 w-3" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => {
                  if (!stationId || !selectedVoiceId) return;
                  void toggleSample(
                    selectedVoiceId,
                    `/api/v1/stations/${stationId}/voice/catalog/${selectedVoiceId}/preview`,
                    {
                      language: script?.language,
                      delivery_mode: deliveryMode,
                      speed,
                      pitch,
                    }
                  );
                }}
              >
                {samplePlayingKey === selectedVoiceId ? "Stop" : "Sample"}
              </Button>
            </div>
          </div>

          {configuredVoices.length === 0 && !voicesQuery.isLoading && (
            <Alert variant="warning" title="No Enabled Voices Available">
              No active voice providers are enabled for this language. Enable a provider in Platform Configurations.
            </Alert>
          )}

          {selectedVoice && !selectedVoice.is_configured && (
            <Alert variant="info" title="Voice Not Active Yet">
              Ask your administrator to enable this voice in Platform Configurations.
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Speaking Style"
              value={deliveryMode}
              onChange={(v) => setDeliveryMode(v as DeliveryMode)}
              options={[
                {
                  value: "rj_expressive",
                  label: "Friendly RJ Style",
                  description: "Upbeat pace (+8%), lifted pitch, warm FM presence",
                },
                {
                  value: "standard_announcement",
                  label: "News / Announcement",
                  description: "Measured pace (-6%), grounded tone, crisp newsroom clarity",
                },
              ]}
            />
            <Dropdown
              label="File Format"
              value={outputFormat}
              onChange={(v) => setOutputFormat(v as "mp3" | "wav")}
              options={[
                { value: "wav", label: "WAV (High Quality)" },
                { value: "mp3", label: "MP3 (Standard Audio)" },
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

          {script && !isBatchMode && (
            <div className="max-h-24 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#16181D] p-3">
              <p className="malayalam-text whitespace-pre-wrap text-xs text-zinc-200">
                {script.current_content}
              </p>
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/[0.08] bg-[#16181D] px-3.5 py-2.5 text-xs text-zinc-200">
            <span>Broadcast Volume Balance & Smooth Fade-In / Fade-Out</span>
            <input
              type="checkbox"
              checked={broadcastNormalize}
              onChange={(e) => setBroadcastNormalize(e.target.checked)}
              className="h-4 w-4 accent-orange-500"
            />
          </label>
        </div>
      )}
    </Modal>
  );
}
