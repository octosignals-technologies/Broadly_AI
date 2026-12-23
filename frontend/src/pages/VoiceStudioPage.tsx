import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Headphones, Mic, Play, Plus, RefreshCw } from "lucide-react";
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
  InlineLoader,
  Modal,
  useToast,
} from "@/components/ui";
import { VoiceSynthesisModal } from "@/components/voice/VoiceSynthesisModal";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch, GenerationJobOut } from "@/lib/api";

export function VoiceStudioPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const stationId = activeStation?.station_id;
  const initialScriptId = searchParams.get("scriptId") ?? "";

  const [synthModalOpen, setSynthModalOpen] = useState(Boolean(initialScriptId));
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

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
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
      ]);
    }
  }, [activeJobQuery.data?.status, queryClient, stationId]);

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

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Voice Studio</h1>
          <p className="text-xs text-zinc-400">
            Turn approved Malayalam, Tamil & English scripts into ready-to-air voice recordings.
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
            Create Audio
          </Button>
        </div>
      </div>

      {/* Recent Audio Requests */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Audio Requests</CardTitle>
          <CardDescription>
            Click any finished item or play button to listen and download.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0"
            data={jobsQuery.data ?? []}
            loading={jobsQuery.isLoading}
            rowKey={(j) => j.id}
            onRowClick={(j) => setActiveJobId(j.id)}
            emptyTitle="No audio recordings yet"
            emptyDescription="Pick an approved script to create your first voice recording."
            emptyAction={
              <Button
                size="sm"
                leftIcon={<Mic className="h-3.5 w-3.5" />}
                onClick={() => setSynthModalOpen(true)}
              >
                Create Audio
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
                      {j.delivery_mode === "rj_expressive" ? "Friendly RJ Style" : "News / Announcement"}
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
                      <>
                        <Button
                          size="icon"
                          variant="secondary"
                          title="Play preview"
                          aria-label="Play preview"
                          leftIcon={<Play className="h-3.5 w-3.5" />}
                          onClick={() => setActiveJobId(j.id)}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Download audio"
                          aria-label="Download audio"
                          leftIcon={<Download className="h-3.5 w-3.5" />}
                          onClick={() => {
                            window.location.href = `/api/v1/stations/${stationId}/audio/${j.audio_asset!.id}/download`;
                          }}
                        />
                      </>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      <VoiceSynthesisModal
        open={synthModalOpen}
        onClose={() => setSynthModalOpen(false)}
        initialScriptId={initialScriptId}
        allowScriptSwitch
        inlinePreview={false}
        onJobQueued={(job) => {
          setActiveJobId(job.id);
          setSynthModalOpen(false);
        }}
      />

      {/* Audio Preview Modal */}
      <Modal
        open={Boolean(activeJobId)}
        onClose={() => setActiveJobId(null)}
        size="md"
        title={activeJobQuery.data?.audio_asset?.title || "Audio Preview"}
        description={
          activeJobQuery.data
            ? `${activeJobQuery.data.voice_name} · ${activeJobQuery.data.output_format.toUpperCase()}`
            : "Loading audio..."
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
