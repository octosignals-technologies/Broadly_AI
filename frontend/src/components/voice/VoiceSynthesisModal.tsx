import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Headphones, Mic, RefreshCw, Send } from "lucide-react";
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
import { formatDuration, getScriptStatusMeta } from "@/lib/scriptFormat";

export interface VoiceSynthesisModalProps {
  open: boolean;
  onClose: () => void;
  initialScriptId?: string;
  allowScriptSwitch?: boolean;
  inlinePreview?: boolean;
  onJobQueued?: (job: GenerationJobOut) => void;
  onCompleted?: (job: GenerationJobOut) => void;
}

export function VoiceSynthesisModal({
  open,
  onClose,
  initialScriptId = "",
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
  const [outputFormat, setOutputFormat] = useState<"mp3" | "wav">("mp3");
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0.0);
  const [broadcastNormalize, setBroadcastNormalize] = useState(true);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedScriptId(initialScriptId);
      setActiveJobId(null);
    }
  }, [open, initialScriptId]);

  const stationQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId && open),
  });

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId],
    queryFn: () => apiFetch<ScriptSummaryOut[]>(`/stations/${stationId}/scripts`),
    enabled: Boolean(stationId && open && allowScriptSwitch),
  });

  const scriptDetailQuery = useQuery({
    queryKey: ["script", stationId, selectedScriptId],
    queryFn: () => apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedScriptId}`),
    enabled: Boolean(stationId && selectedScriptId && open),
  });

  const voicesQuery = useQuery({
    queryKey: ["voice-catalog", stationId, scriptDetailQuery.data?.language],
    queryFn: () => {
      const lang = scriptDetailQuery.data?.language;
      return apiFetch<VoicePresetOut[]>(
        `/stations/${stationId}/voice/catalog${lang ? `?language=${lang}` : ""}`
      );
    },
    enabled: Boolean(stationId && open && (!selectedScriptId || scriptDetailQuery.data)),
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

  const activeJobQuery = useQuery({
    queryKey: ["voice-job", stationId, activeJobId],
    queryFn: () => apiFetch<GenerationJobOut>(`/stations/${stationId}/voice/jobs/${activeJobId}`),
    enabled: Boolean(stationId && activeJobId && open && inlinePreview),
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      return st === "queued" || st === "processing" ? 1200 : false;
    },
  });

  useEffect(() => {
    const job = activeJobQuery.data;
    if (!job) return;
    if (job.status === "succeeded" || job.status === "failed") {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, selectedScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["script-audio", stationId, selectedScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
      ]);
      if (job.status === "succeeded") {
        onCompleted?.(job);
      }
    }
  }, [activeJobQuery.data, queryClient, stationId, selectedScriptId, onCompleted]);

  const queueSynthesisRequest = () => {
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
  };

  const generateMutation = useMutation({
    mutationFn: async (approveFirst: boolean) => {
      if (!stationId || !selectedScriptId) throw new Error("Missing script context");
      if (approveFirst) {
        await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedScriptId}/review`, {
          method: "POST",
          body: JSON.stringify({ decision: "approve", comment: null }),
        });
      }
      return queueSynthesisRequest();
    },
    onSuccess: async (job, approveFirst) => {
      toast({
        title: approveFirst ? "Approved & audio queued" : "Audio generation queued",
        description: `Processing ${job.voice_name}...`,
        variant: "info",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, selectedScriptId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
      if (inlinePreview) {
        setActiveJobId(job.id);
      } else {
        onJobQueued?.(job);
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
    mutationFn: () =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedScriptId}/submit`, {
        method: "POST",
        body: JSON.stringify({ note: null }),
      }),
    onSuccess: async (updated) => {
      toast({
        title: "Submitted for review",
        description: `"${updated.title}" sent to the review queue.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["script", stationId, selectedScriptId] }),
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
    onSuccess: async (job) => {
      setActiveJobId(job.id);
      toast({ title: "Retry queued", variant: "info" });
      await queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] });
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      size={activeJobId ? "md" : "lg"}
      title={
        activeJobId
          ? activeJobQuery.data?.audio_asset?.title || "Audio Preview"
          : "Create Voice Audio"
      }
      description={
        activeJobId
          ? activeJobQuery.data
            ? `${activeJobQuery.data.voice_name} · ${activeJobQuery.data.output_format.toUpperCase()}`
            : "Creating your audio..."
          : "Choose a voice and adjust speed or tone for your script."
      }
      footer={
        activeJobId ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setActiveJobId(null)}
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
              {script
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
                  disabled={!selectedScriptId || !selectedVoiceId || Boolean(selectedVoice && !selectedVoice.is_configured)}
                  leftIcon={<Check className="h-3.5 w-3.5" />}
                  onClick={() => generateMutation.mutate(true)}
                >
                  Approve & Create Audio
                </Button>
              ) : (
                <Button
                  loading={generateMutation.isPending}
                  disabled={
                    !selectedScriptId ||
                    !selectedVoiceId ||
                    !canQueueDirectly ||
                    Boolean(selectedVoice && !selectedVoice.is_configured)
                  }
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  onClick={() => generateMutation.mutate(false)}
                >
                  Generate Audio
                </Button>
              )}
            </div>
          </div>
        )
      }
    >
      {activeJobId ? (
        !activeJobQuery.data ||
        activeJobQuery.data.status === "queued" ||
        activeJobQuery.data.status === "processing" ? (
          <div className="py-6">
            <InlineLoader label="Creating your voice recording..." />
          </div>
        ) : activeJobQuery.data.status === "failed" ? (
          <Alert
            variant="error"
            title="Could Not Create Audio"
            action={
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate(activeJobQuery.data!.id)}
              >
                Try Again
              </Button>
            }
          >
            {activeJobQuery.data.error_message || "Voice generation failed. Please try again."}
          </Alert>
        ) : activeJobQuery.data.audio_asset ? (
          <AudioPreviewCard
            autoPlay
            title={activeJobQuery.data.audio_asset.title}
            language={activeJobQuery.data.audio_asset.language}
            revisionLabel={`Version v${activeJobQuery.data.audio_asset.revision_number}`}
            durationSeconds={activeJobQuery.data.audio_asset.duration_seconds}
            voiceName={activeJobQuery.data.audio_asset.voice_name}
            streamUrl={`/api/v1/stations/${stationId}/audio/${activeJobQuery.data.audio_asset.id}/stream`}
            onDownload={() => {
              window.location.href = `/api/v1/stations/${stationId}/audio/${activeJobQuery.data!.audio_asset!.id}/download`;
            }}
          />
        ) : null
      ) : (
        <div className="space-y-3.5">
          {allowScriptSwitch ? (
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
                  {script.title}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-zinc-400">
                  {script.language.toUpperCase()} · {getScriptStatusMeta(script.status).label}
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

          <Dropdown
            label="Voice"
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
                { value: "mp3", label: "MP3 (Standard Audio)" },
                { value: "wav", label: "WAV (High Quality)" },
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

          {script && (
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
