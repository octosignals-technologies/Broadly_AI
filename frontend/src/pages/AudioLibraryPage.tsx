import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Download, ExternalLink, Headphones, Mic, Play, Search, Trash2 } from "lucide-react";
import {
  ActionMenu,
  Alert,
  AudioPreviewCard,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmModal,
  DataTable,
  Dropdown,
  Input,
  Modal,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch, ApiError, AudioAssetOut, LANGUAGE_OPTIONS } from "@/lib/api";
import { formatDuration } from "@/lib/scriptFormat";

export function AudioLibraryPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;

  const [search, setSearch] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [formatFilter, setFormatFilter] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<AudioAssetOut | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    mode: "archive" | "restore" | "delete";
    asset: AudioAssetOut;
  } | null>(null);

  const audioQuery = useQuery({
    queryKey: ["audio-assets", stationId, search, languageFilter, formatFilter, showArchived],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (languageFilter) params.set("language", languageFilter);
      if (formatFilter) params.set("file_format", formatFilter);
      if (showArchived) {
        params.set("include_archived", "true");
        params.set("archived_only", "true");
      }
      const qs = params.toString();
      return apiFetch<AudioAssetOut[]>(
        `/stations/${stationId}/audio${qs ? `?${qs}` : ""}`
      );
    },
    enabled: Boolean(stationId),
  });

  const archiveMutation = useMutation({
    mutationFn: (assetId: string) =>
      apiFetch<AudioAssetOut>(`/stations/${stationId}/audio/${assetId}/archive`, {
        method: "POST",
      }),
    onSuccess: async (asset) => {
      toast({ title: "Audio archived", description: asset.title, variant: "info" });
      if (previewAsset?.id === asset.id) setPreviewAsset(null);
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Archive failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const unarchiveMutation = useMutation({
    mutationFn: (assetId: string) =>
      apiFetch<AudioAssetOut>(`/stations/${stationId}/audio/${assetId}/unarchive`, {
        method: "POST",
      }),
    onSuccess: async (asset) => {
      toast({ title: "Audio restored", description: asset.title, variant: "success" });
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Restore failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (assetId: string) =>
      apiFetch<void>(`/stations/${stationId}/audio/${assetId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      const deletedTitle = confirmAction?.asset.title ?? "Audio asset";
      toast({
        title: "Audio permanently deleted",
        description: `${deletedTitle} was removed from storage.`,
        variant: "info",
      });
      if (previewAsset?.id === confirmAction?.asset.id) setPreviewAsset(null);
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const downloadAsset = (asset: AudioAssetOut) => {
    window.location.href = `/api/v1/stations/${stationId}/audio/${asset.id}/download`;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Audio Library</h1>
          <p className="text-xs text-zinc-400">
            Listen, download, and manage saved voice recordings for your station.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#16181D] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${!showArchived
                ? "bg-orange-500/20 text-orange-300"
                : "text-zinc-400 hover:text-zinc-200"
                }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${showArchived
                ? "bg-orange-500/20 text-orange-300"
                : "text-zinc-400 hover:text-zinc-200"
                }`}
            >
              <Archive className="h-3 w-3" />
              Archived
            </button>
          </div>
          <Link to="/voice-studio">
            <Button size="sm" leftIcon={<Mic className="h-3.5 w-3.5" />}>
              Voice Studio
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="grid gap-3 p-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <Input
              placeholder="Search by script title or voice..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftAddon={<Search className="h-3.5 w-3.5" />}
            />
          </div>
          <div className="sm:col-span-3">
            <Dropdown
              clearable
              placeholder="All languages"
              value={languageFilter}
              onChange={setLanguageFilter}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.shortLabel,
                badge: l.badge,
              }))}
            />
          </div>
          <div className="sm:col-span-3">
            <Dropdown
              clearable
              placeholder="All formats"
              value={formatFilter}
              onChange={setFormatFilter}
              options={[
                { value: "mp3", label: "MP3 Broadcast", badge: "MP3" },
                { value: "wav", label: "WAV Uncompressed", badge: "WAV" },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Audio Assets Table */}
      <Card>
        <CardContent className="p-0">
          {audioQuery.isError ? (
            <div className="p-4">
              <Alert variant="error" title="Could not load audio library">
                {(audioQuery.error as Error).message}
              </Alert>
            </div>
          ) : (
            <DataTable
              className="rounded-none border-0"
              data={(audioQuery.data ?? []).filter((a) =>
                showArchived ? a.is_archived : !a.is_archived
              )}
              loading={audioQuery.isLoading}
              rowKey={(a) => a.id}
              onRowClick={(a) => setPreviewAsset(a)}
              emptyTitle={showArchived ? "No archived audio" : "No generated audio yet"}
              emptyDescription={
                showArchived
                  ? "Audio recordings you archive appear here so you can restore or permanently delete them."
                  : "Approve a script and synthesize it in AI Voice Studio to build your audio library."
              }
              emptyAction={
                showArchived ? (
                  <Button size="sm" variant="secondary" onClick={() => setShowArchived(false)}>
                    View Active Audio
                  </Button>
                ) : (
                  <Link to="/voice-studio">
                    <Button size="sm" leftIcon={<Mic className="h-3.5 w-3.5" />}>
                      Open Voice Studio
                    </Button>
                  </Link>
                )
              }
              columns={[
                {
                  key: "title",
                  header: "Audio Recording",
                  sortable: true,
                  sortValue: (a) => a.title,
                  render: (a) => (
                    <div className="flex items-start gap-2.5">
                      <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                      <div className="min-w-0">
                        <p className="malayalam-text font-medium text-zinc-100">{a.title}</p>
                        <p className="text-xs text-zinc-400">
                          {a.voice_name} ·{" "}
                          {a.delivery_mode === "rj_expressive" ? "Friendly RJ" : "Announcement"}
                        </p>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "language",
                  header: "Lang",
                  sortable: true,
                  sortValue: (a) => a.language,
                  render: (a) => <Badge variant="brand">{a.language.toUpperCase()}</Badge>,
                },
                {
                  key: "revision",
                  header: "Rev",
                  render: (a) => (
                    <Badge variant="generated">v{a.revision_number}</Badge>
                  ),
                },
                {
                  key: "format",
                  header: "Format",
                  render: (a) => {
                    const kb = Math.max(1, Math.round(a.file_size_bytes / 1024));
                    return (
                      <span className="font-mono text-xs text-zinc-300">
                        {a.file_format.toUpperCase()} · {kb} KB
                      </span>
                    );
                  },
                },
                {
                  key: "duration",
                  header: "Duration",
                  sortable: true,
                  sortValue: (a) => a.duration_seconds,
                  render: (a) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-200">
                      {formatDuration(a.duration_seconds)}
                    </span>
                  ),
                },
                {
                  key: "created_at",
                  header: "Created",
                  sortable: true,
                  sortValue: (a) => a.created_at,
                  render: (a) => (
                    <span className="text-xs text-zinc-400">
                      {new Date(a.created_at).toLocaleDateString()}
                    </span>
                  ),
                },
                {
                  key: "actions",
                  header: "Actions",
                  align: "right",
                  render: (a) => (
                    <div
                      className="inline-flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!a.is_archived ? (
                        <>
                          <Button
                            size="icon"
                            variant="secondary"
                            title="Play preview"
                            aria-label="Play preview"
                            leftIcon={<Play className="h-3.5 w-3.5" />}
                            onClick={() => setPreviewAsset(a)}
                          />
                          <Button
                            size="icon"
                            variant="secondary"
                            title="Download audio"
                            aria-label="Download audio"
                            leftIcon={<Download className="h-3.5 w-3.5" />}
                            onClick={() => downloadAsset(a)}
                          />
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Restore audio"
                          leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />}
                          onClick={() => setConfirmAction({ mode: "restore", asset: a })}
                        >
                          Restore
                        </Button>
                      )}
                      <ActionMenu
                        items={[
                          ...(a.is_archived
                            ? [
                              {
                                id: "play",
                                label: "Play Preview",
                                icon: <Play className="h-3.5 w-3.5" />,
                                onClick: () => setPreviewAsset(a),
                              },
                              {
                                id: "download",
                                label: "Download Audio",
                                icon: <Download className="h-3.5 w-3.5" />,
                                onClick: () => downloadAsset(a),
                              },
                            ]
                            : []),
                          {
                            id: "source",
                            label: "View Source Script",
                            icon: <ExternalLink className="h-3.5 w-3.5" />,
                            onClick: () => navigate(`/scripts/${a.script_id}`),
                          },
                          ...(!a.is_archived
                            ? [
                              {
                                id: "archive",
                                label: "Archive",
                                icon: <Archive className="h-3.5 w-3.5" />,
                                dividerBefore: true,
                                onClick: () => setConfirmAction({ mode: "archive", asset: a }),
                              },
                            ]
                            : [
                              {
                                id: "restore",
                                label: "Restore Audio",
                                icon: <ArchiveRestore className="h-3.5 w-3.5" />,
                                dividerBefore: true,
                                onClick: () => setConfirmAction({ mode: "restore", asset: a }),
                              },
                            ]),
                          {
                            id: "delete",
                            label: "Delete Permanently",
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            variant: "danger",
                            onClick: () => setConfirmAction({ mode: "delete", asset: a }),
                          },
                        ]}
                      />
                    </div>
                  ),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {/* Play Preview Modal */}
      <Modal
        open={Boolean(previewAsset)}
        onClose={() => setPreviewAsset(null)}
        size="md"
        title={previewAsset?.title ?? "Audio Preview"}
        description={
          previewAsset
            ? `${previewAsset.voice_name} · ${previewAsset.file_format.toUpperCase()} (${Math.max(1, Math.round(previewAsset.file_size_bytes / 1024))} KB)`
            : undefined
        }
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {previewAsset ? (
              <Link to={`/scripts/${previewAsset.script_id}`}>
                <Button size="sm" variant="ghost" leftIcon={<ExternalLink className="h-3.5 w-3.5" />}>
                  Source Script (Rev v{previewAsset.revision_number})
                </Button>
              </Link>
            ) : (
              <span />
            )}
            <Button variant="ghost" onClick={() => setPreviewAsset(null)}>
              Close
            </Button>
          </div>
        }
      >
        {previewAsset && (
          <AudioPreviewCard
            autoPlay
            title={previewAsset.title}
            subtitle={`${previewAsset.file_format.toUpperCase()} · ${previewAsset.delivery_mode === "rj_expressive" ? "RJ Expressive" : "Standard"}`}
            language={previewAsset.language}
            revisionLabel={`Rev v${previewAsset.revision_number}`}
            durationSeconds={previewAsset.duration_seconds}
            voiceName={previewAsset.voice_name}
            streamUrl={`/api/v1/stations/${stationId}/audio/${previewAsset.id}/stream`}
            onDownload={() => downloadAsset(previewAsset)}
          />
        )}
      </Modal>

      {(() => {
        const meta = confirmAction
          ? {
            archive: {
              title: "Archive audio asset?",
              description: `"${confirmAction.asset.title}" will move to the Archived tab so you can restore it anytime.`,
              confirmLabel: "Archive",
              variant: "danger" as const,
              loading: archiveMutation.isPending,
              onConfirm: () => archiveMutation.mutate(confirmAction.asset.id),
            },
            restore: {
              title: "Restore audio asset?",
              description: `"${confirmAction.asset.title}" will be restored back to the active Audio Library.`,
              confirmLabel: "Restore Audio",
              variant: "primary" as const,
              loading: unarchiveMutation.isPending,
              onConfirm: () => unarchiveMutation.mutate(confirmAction.asset.id),
            },
            delete: {
              title: "Delete audio permanently?",
              description: `This will permanently delete "${confirmAction.asset.title}" and remove its audio file from disk.`,
              confirmLabel: "Delete Permanently",
              variant: "danger" as const,
              loading: deleteMutation.isPending,
              onConfirm: () => deleteMutation.mutate(confirmAction.asset.id),
            },
          }[confirmAction.mode]
          : null;

        return (
          <ConfirmModal
            open={Boolean(confirmAction)}
            onClose={() => setConfirmAction(null)}
            onConfirm={() => meta?.onConfirm()}
            loading={meta?.loading ?? false}
            title={meta?.title ?? ""}
            description={meta?.description ?? ""}
            confirmLabel={meta?.confirmLabel ?? "Confirm"}
            variant={meta?.variant ?? "primary"}
          />
        );
      })()}
    </div>
  );
}
