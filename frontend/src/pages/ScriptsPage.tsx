import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  AudioLines,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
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
  Textarea,
  useToast,
} from "@/components/ui";
import { VoiceSynthesisModal } from "@/components/voice/VoiceSynthesisModal";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  AudioAssetOut,
  LANGUAGE_OPTIONS,
  RevisionSourceType,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptDetailOut,
  ScriptLatestAudioOut,
  ScriptStatus,
  ScriptSummaryOut,
  ScriptTemplateOut,
  StationOut,
  SupportedLanguage,
} from "@/lib/api";
import { estimateReadingDurationSeconds, normalizeScriptText } from "@/lib/malayalam";
import { formatDuration, getContentTypeLabel, getScriptStatusMeta } from "@/lib/scriptFormat";

export function ScriptsPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isReviewer =
    activeStation?.role === "station_admin" || activeStation?.role === "reviewer";

  const [searchQuery, setSearchQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>(activeStation?.default_language ?? "ml");
  const [contentType, setContentType] = useState<ScriptContentType>("rj_link");
  const [sourceType, setSourceType] = useState<RevisionSourceType>("manual");
  const [topic, setTopic] = useState("");
  const [targetDuration, setTargetDuration] = useState("");
  const [content, setContent] = useState("");
  const [seriesPartCount, setSeriesPartCount] = useState(1);
  const [partTexts, setPartTexts] = useState<string[]>(["", "", ""]);

  const [confirmAction, setConfirmAction] = useState<{
    mode: "archive" | "restore" | "delete";
    script: ScriptSummaryOut;
  } | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [quickVoiceScriptId, setQuickVoiceScriptId] = useState<string | null>(null);
  const [batchVoiceScriptIds, setBatchVoiceScriptIds] = useState<string[]>([]);
  const [previewState, setPreviewState] = useState<{
    script: ScriptSummaryOut;
    audio: ScriptLatestAudioOut;
  } | null>(null);
  const [audioActionScriptId, setAudioActionScriptId] = useState<string | null>(null);

  const resolveLatestAudio = async (s: ScriptSummaryOut): Promise<ScriptLatestAudioOut | null> => {
    if (s.latest_audio) return s.latest_audio;
    if (!stationId) return null;
    const assets = await apiFetch<AudioAssetOut[]>(`/stations/${stationId}/audio?script_id=${s.id}`);
    const latest = assets[0];
    if (!latest) return null;
    return {
      id: latest.id,
      revision_number: latest.revision_number,
      voice_name: latest.voice_name,
      file_format: latest.file_format,
      file_size_bytes: latest.file_size_bytes,
      duration_seconds: latest.duration_seconds,
    };
  };

  const handleOpenPreview = async (s: ScriptSummaryOut) => {
    setAudioActionScriptId(s.id);
    try {
      const audio = await resolveLatestAudio(s);
      if (!audio) {
        setQuickVoiceScriptId(s.id);
        return;
      }
      setPreviewState({ script: s, audio });
    } catch (err) {
      toast({
        title: "Could not load audio preview",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    } finally {
      setAudioActionScriptId(null);
    }
  };

  const handleDownloadGenerated = async (s: ScriptSummaryOut) => {
    setAudioActionScriptId(s.id);
    try {
      const audio = await resolveLatestAudio(s);
      if (!audio) {
        toast({
          title: "No audio file found",
          description: "Generate voice audio for this script first.",
          variant: "warning",
        });
        return;
      }
      window.location.href = `/api/v1/stations/${stationId}/audio/${audio.id}/download`;
    } catch (err) {
      toast({
        title: "Download failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    } finally {
      setAudioActionScriptId(null);
    }
  };

  const stationQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId),
  });

  const templatesQuery = useQuery({
    queryKey: ["script-templates", stationId],
    queryFn: () => apiFetch<ScriptTemplateOut[]>(`/stations/${stationId}/templates`),
    enabled: Boolean(stationId && createOpen),
  });

  const applyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = (templatesQuery.data ?? []).find((t) => t.id === tplId);
    if (!tpl) return;
    setLanguage(tpl.language);
    setContentType(tpl.content_type);
    setTargetDuration(String(tpl.default_duration_seconds));
    if (tpl.topic_hint) setTopic(tpl.topic_hint);
    setContent(tpl.template_text);
  };

  const isArchivedView = showArchived || statusFilter === "archived";

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId, searchQuery, languageFilter, statusFilter, showArchived],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (languageFilter) params.set("language", languageFilter);
      if (isArchivedView) {
        params.set("include_archived", "true");
        params.set("archived_only", "true");
        params.set("status", "archived");
      } else if (statusFilter) {
        params.set("status", statusFilter);
      }
      const qs = params.toString();
      return apiFetch<ScriptSummaryOut[]>(
        `/stations/${stationId}/scripts${qs ? `?${qs}` : ""}`
      );
    },
    enabled: Boolean(stationId),
  });

  const createMutation = useMutation({
    mutationFn: async (nextStep: "draft" | "submit" | "voice") => {
      if (!stationId) throw new Error("No active station");
      const parsedTarget = targetDuration.trim() ? Number(targetDuration) : null;
      const items =
        seriesPartCount > 1
          ? Array.from({ length: seriesPartCount }, (_, idx) => ({
              title: `${title.trim()} — Part ${idx + 1}/${seriesPartCount}`,
              content: normalizeScriptText(partTexts[idx] ?? ""),
            }))
          : [{ title: title.trim(), content: normalizeScriptText(content) }];

      const savedList: ScriptDetailOut[] = [];
      for (const item of items) {
        let created = await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts`, {
          method: "POST",
          body: JSON.stringify({
            title: item.title,
            language,
            content_type: contentType,
            source_type: sourceType,
            topic: topic.trim() || null,
            target_duration_seconds: parsedTarget && parsedTarget >= 5 ? parsedTarget : null,
            content: item.content,
          }),
        });
        if (nextStep === "submit") {
          created = await apiFetch<ScriptDetailOut>(
            `/stations/${stationId}/scripts/${created.id}/submit`,
            {
              method: "POST",
              body: JSON.stringify({ note: null }),
            }
          );
        }
        savedList.push(created);
      }
      return savedList;
    },
    onSuccess: async (createdList, nextStep) => {
      setCreateOpen(false);
      setTitle("");
      setTopic("");
      setTargetDuration("");
      setContent("");
      setSeriesPartCount(1);
      setPartTexts(["", "", ""]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
      ]);
      if (nextStep === "voice") {
        if (createdList.length > 1) {
          toast({
            title: `Saved ${createdList.length} continuous scripts`,
            description: `Choose voice to generate ${createdList.length} separate audios.`,
            variant: "success",
          });
          setBatchVoiceScriptIds(createdList.map((s) => s.id));
        } else if (createdList[0]) {
          toast({
            title: "Script saved! Choose voice",
            description: `${createdList[0].title} (Rev v1) ready for synthesis.`,
            variant: "success",
          });
          setQuickVoiceScriptId(createdList[0].id);
        }
        return;
      }
      if (createdList.length > 1) {
        toast({
          title:
            nextStep === "submit"
              ? `Saved & submitted ${createdList.length} scripts`
              : `Created ${createdList.length} continuous scripts`,
          description: "All parts added to your Script Library.",
          variant: "success",
        });
        return;
      }
      const created = createdList[0];
      toast({
        title: nextStep === "submit" ? "Script saved & submitted" : "Script created",
        description: `${created.title} (Rev v1) saved.`,
        variant: "success",
      });
      navigate(`/scripts/${created.id}`);
    },
    onError: (err) => {
      toast({
        title: "Failed to create script",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const requiresApproval = stationQuery.data?.require_approval_before_audio ?? true;
  const canQuickVoiceCreate = isReviewer || !requiresApproval;

  const duplicateMutation = useMutation({
    mutationFn: (scriptId: string) =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/duplicate`, {
        method: "POST",
      }),
    onSuccess: async (copy) => {
      toast({
        title: "Script duplicated",
        description: `Created "${copy.title}".`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["scripts", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Duplicate failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (scriptId: string) =>
      apiFetch<ScriptSummaryOut>(`/stations/${stationId}/scripts/${scriptId}/archive`, {
        method: "POST",
      }),
    onSuccess: async (archived) => {
      toast({
        title: "Script archived",
        description: `"${archived.title}" moved to Archive.`,
        variant: "info",
      });
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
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
    mutationFn: (scriptId: string) =>
      apiFetch<ScriptSummaryOut>(`/stations/${stationId}/scripts/${scriptId}/unarchive`, {
        method: "POST",
      }),
    onSuccess: async (restored) => {
      toast({
        title: "Script restored",
        description: `"${restored.title}" moved back to Active scripts.`,
        variant: "success",
      });
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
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
    mutationFn: (scriptId: string) =>
      apiFetch<void>(`/stations/${stationId}/scripts/${scriptId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      const deletedTitle = confirmAction?.script.title ?? "Script";
      toast({
        title: "Script deleted",
        description: `"${deletedTitle}" and its associated audio files were permanently removed.`,
        variant: "info",
      });
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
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

  const submitMutation = useMutation({
    mutationFn: (scriptId: string) =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/submit`, {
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
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics", stationId] }),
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

  const approveMutation = useMutation({
    mutationFn: (scriptId: string) =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/review`, {
        method: "POST",
        body: JSON.stringify({ decision: "approve", comment: null }),
      }),
    onSuccess: async (updated) => {
      toast({
        title: "Script approved",
        description: `"${updated.title}" (v${updated.current_revision_number}) is ready for voice generation.`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Approval failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const activeSeriesTexts =
    seriesPartCount > 1 ? partTexts.slice(0, seriesPartCount) : [content];
  const hasAllRequiredText =
    Boolean(title.trim()) && activeSeriesTexts.every((txt) => Boolean(txt.trim()));
  const liveEstSeconds = activeSeriesTexts.reduce(
    (sum, txt) => sum + estimateReadingDurationSeconds(txt, language),
    0
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Script Library</h1>
          <p className="text-xs text-zinc-400">
            Create, paste, review, and version Malayalam, Tamil & English scripts ready for voice generation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#16181D] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setShowArchived(false);
                if (statusFilter === "archived") setStatusFilter("");
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition ${!isArchivedView
                ? "bg-orange-500/20 text-orange-300"
                : "text-zinc-400 hover:text-zinc-200"
                }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => {
                setShowArchived(true);
                if (statusFilter && statusFilter !== "archived") setStatusFilter("");
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${isArchivedView
                ? "bg-orange-500/20 text-orange-300"
                : "text-zinc-400 hover:text-zinc-200"
                }`}
            >
              <Archive className="h-3 w-3" />
              Archived
            </button>
          </div>
          <Button
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setLanguage(activeStation?.default_language ?? "ml");
              setCreateOpen(true);
            }}
          >
            New Script
          </Button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="grid gap-3 p-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <Input
              placeholder="Search title or topic..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftAddon={<Search className="h-3.5 w-3.5" />}
            />
          </div>
          <div className="md:col-span-3">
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
          <div className="md:col-span-3">
            <Dropdown
              clearable
              disabled={isArchivedView}
              placeholder={isArchivedView ? "Archived only" : "All statuses"}
              value={isArchivedView ? "" : statusFilter}
              onChange={(v) => {
                setStatusFilter(v as ScriptStatus | "");
                setShowArchived(v === "archived");
              }}
              options={[
                { value: "draft", label: "Draft" },
                { value: "submitted", label: "Submitted" },
                { value: "in_review", label: "In Review" },
                { value: "changes_requested", label: "Changes Requested" },
                { value: "approved", label: "Approved" },
                { value: "rejected", label: "Rejected" },
                { value: "audio_generated", label: "Audio Generated" },
                { value: "archived", label: "Archived" },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Scripts DataTable */}
      <Card>
        <CardContent className="p-0">
          {scriptsQuery.isError ? (
            <div className="p-5">
              <Alert variant="error" title="Could not load scripts">
                {(scriptsQuery.error as Error).message}
              </Alert>
            </div>
          ) : (
            <DataTable
              className="rounded-none border-0"
              data={(scriptsQuery.data ?? []).filter((s) =>
                isArchivedView ? s.is_archived : !s.is_archived
              )}
              loading={scriptsQuery.isLoading}
              rowKey={(s) => s.id}
              onRowClick={(s) => navigate(`/scripts/${s.id}`)}
              emptyTitle={isArchivedView ? "No archived scripts" : "No scripts match your filters"}
              emptyDescription={
                isArchivedView
                  ? "Scripts you archive appear here so you can restore or permanently delete them."
                  : "Write a manual script or paste an existing script to convert into audio."
              }
              emptyAction={
                isArchivedView ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setShowArchived(false);
                      setStatusFilter("");
                    }}
                  >
                    View Active Scripts
                  </Button>
                ) : (
                  <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>
                    Create Script
                  </Button>
                )
              }
              columns={[
                {
                  key: "title",
                  header: "Script",
                  sortable: true,
                  sortValue: (s) => s.title,
                  render: (s) => (
                    <div className="flex items-start gap-2.5">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                      <div>
                        <p className="malayalam-text font-medium text-zinc-100">{s.title}</p>
                        <p className="text-xs text-zinc-400">
                          {getContentTypeLabel(s.content_type)}
                          {s.topic ? ` · ${s.topic}` : ""}
                        </p>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "language",
                  header: "Lang",
                  sortable: true,
                  sortValue: (s) => s.language,
                  render: (s) => <Badge variant="brand">{s.language.toUpperCase()}</Badge>,
                },
                {
                  key: "revision",
                  header: "Version",
                  render: (s) => (
                    <span className="font-mono text-xs text-zinc-300">
                      v{s.current_revision_number}
                    </span>
                  ),
                },
                {
                  key: "duration",
                  header: "Read Time",
                  sortable: true,
                  sortValue: (s) => s.estimated_duration_seconds,
                  render: (s) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-300">
                      {formatDuration(s.estimated_duration_seconds)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  sortable: true,
                  sortValue: (s) => s.status,
                  render: (s) => {
                    const meta = getScriptStatusMeta(s.status);
                    return (
                      <Badge variant={meta.variant} dot>
                        {meta.label}
                      </Badge>
                    );
                  },
                },
                {
                  key: "actions",
                  header: "Actions",
                  align: "right",
                  render: (s) => {
                    const canDirectApprove =
                      isReviewer &&
                      !s.is_archived &&
                      ["draft", "submitted", "in_review", "changes_requested", "rejected"].includes(s.status);
                    const canQuickSubmit =
                      !s.is_archived &&
                      ["draft", "changes_requested", "rejected"].includes(s.status);

                    const hasGeneratedAudio = Boolean(s.latest_audio || s.status === "audio_generated");
                    const moreItems = s.is_archived
                      ? [
                        {
                          id: "restore",
                          label: "Restore Script",
                          icon: <ArchiveRestore className="h-3.5 w-3.5" />,
                          onClick: () => setConfirmAction({ mode: "restore", script: s }),
                        },
                        {
                          id: "duplicate",
                          label: "Duplicate as Draft",
                          icon: <Copy className="h-3.5 w-3.5" />,
                          onClick: () => duplicateMutation.mutate(s.id),
                        },
                        {
                          id: "delete",
                          label: "Delete Permanently",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          variant: "danger" as const,
                          dividerBefore: true,
                          onClick: () => setConfirmAction({ mode: "delete", script: s }),
                        },
                      ]
                      : [
                        ...(hasGeneratedAudio
                          ? [
                            {
                              id: "revoice",
                              label: "New Voice Take",
                              icon: <AudioLines className="h-3.5 w-3.5" />,
                              onClick: () => setQuickVoiceScriptId(s.id),
                            },
                          ]
                          : []),
                        {
                          id: "duplicate",
                          label: "Duplicate",
                          icon: <Copy className="h-3.5 w-3.5" />,
                          onClick: () => duplicateMutation.mutate(s.id),
                        },
                        {
                          id: "archive",
                          label: "Archive",
                          icon: <Archive className="h-3.5 w-3.5" />,
                          dividerBefore: true,
                          onClick: () => setConfirmAction({ mode: "archive", script: s }),
                        },
                        {
                          id: "delete",
                          label: "Delete Permanently",
                          icon: <Trash2 className="h-3.5 w-3.5" />,
                          variant: "danger" as const,
                          onClick: () => setConfirmAction({ mode: "delete", script: s }),
                        },
                      ];

                    return (
                      <div
                        className="inline-flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canDirectApprove && (
                          <Button
                            size="sm"
                            variant="primary"
                            title="Approve directly for audio generation"
                            leftIcon={<Check className="h-3.5 w-3.5" />}
                            loading={approveMutation.isPending && approveMutation.variables === s.id}
                            onClick={() => approveMutation.mutate(s.id)}
                          >
                            Approve
                          </Button>
                        )}
                        {canQuickSubmit && (
                          <Button
                            size="icon"
                            variant="secondary"
                            title="Submit draft for editorial review"
                            aria-label="Submit draft for editorial review"
                            leftIcon={<Send className="h-3.5 w-3.5" />}
                            loading={submitMutation.isPending && submitMutation.variables === s.id}
                            onClick={() => submitMutation.mutate(s.id)}
                          />
                        )}
                        {!s.is_archived && hasGeneratedAudio && (
                          <>
                            <Button
                              size="icon"
                              variant="secondary"
                              title="Play audio preview"
                              aria-label="Play audio preview"
                              loading={audioActionScriptId === s.id}
                              leftIcon={<Play className="h-3.5 w-3.5" />}
                              onClick={() => handleOpenPreview(s)}
                            />
                            <Button
                              size="icon"
                              variant="secondary"
                              title="Download generated audio"
                              aria-label="Download generated audio"
                              leftIcon={<Download className="h-3.5 w-3.5" />}
                              onClick={() => handleDownloadGenerated(s)}
                            />
                          </>
                        )}
                        {!s.is_archived && !hasGeneratedAudio && (
                          <Button
                            size="icon"
                            variant="secondary"
                            title="Generate voice audio"
                            aria-label="Generate voice audio"
                            leftIcon={<AudioLines className="h-3.5 w-3.5" />}
                            onClick={() => setQuickVoiceScriptId(s.id)}
                          />
                        )}
                        {s.is_archived && (
                          <Button
                            size="sm"
                            variant="secondary"
                            title="Restore from archive"
                            leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />}
                            onClick={() => setConfirmAction({ mode: "restore", script: s })}
                          >
                            Restore
                          </Button>
                        )}
                        <ActionMenu items={moreItems} />
                      </div>
                    );
                  },
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {/* New Manual / Pasted Script Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        size="lg"
        title="New Radio Script"
        description="Write or paste a script and save it to your library."
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-orange-300">
              <Clock className="h-3.5 w-3.5" />
              Read Time: {formatDuration(liveEstSeconds)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                loading={createMutation.isPending && createMutation.variables === "draft"}
                disabled={!hasAllRequiredText}
                onClick={() => createMutation.mutate("draft")}
              >
                {seriesPartCount > 1 ? `Save ${seriesPartCount} Scripts` : "Save Script"}
              </Button>
              {canQuickVoiceCreate ? (
                <Button
                  loading={createMutation.isPending && createMutation.variables === "voice"}
                  disabled={!hasAllRequiredText}
                  leftIcon={<AudioLines className="h-3.5 w-3.5" />}
                  onClick={() => createMutation.mutate("voice")}
                >
                  {seriesPartCount > 1 ? `Save & ${seriesPartCount} Audios` : "Save & Voice"}
                </Button>
              ) : (
                <Button
                  loading={createMutation.isPending && createMutation.variables === "submit"}
                  disabled={!hasAllRequiredText}
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                  onClick={() => createMutation.mutate("submit")}
                >
                  {seriesPartCount > 1 ? `Save & Submit ${seriesPartCount}` : "Save & Submit"}
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {(templatesQuery.data ?? []).length > 0 && (
            <Dropdown
              label="Load from Station Template (Optional)"
              clearable
              placeholder="Start blank or pick a template..."
              value={selectedTemplateId}
              onChange={applyTemplate}
              options={(templatesQuery.data ?? []).map((t) => ({
                value: t.id,
                label: t.name,
                badge: t.language.toUpperCase(),
              }))}
            />
          )}
          <Input
            label="Script Title"
            placeholder="മോർണിംഗ് ഡ്രൈവ് — ട്രാഫിക് അപ്ഡേറ്റ്"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <Dropdown
              label="Language"
              value={language}
              onChange={(val) => setLanguage(val as SupportedLanguage)}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.label,
                badge: l.badge,
              }))}
            />
            <Dropdown
              label="Content Type"
              searchable
              value={contentType}
              onChange={(val) => setContentType(val as ScriptContentType)}
              options={SCRIPT_CONTENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <Dropdown
              label="Input Method"
              value={sourceType}
              onChange={(val) => setSourceType(val as RevisionSourceType)}
              options={[
                { value: "manual", label: "Written Manually" },
                { value: "pasted", label: "Pasted Existing Script" },
              ]}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Topic / Context (Optional)"
              placeholder="Morning commute update for Kochi"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <Input
              label="Target Seconds (Per Part)"
              type="number"
              min={5}
              max={7200}
              placeholder="e.g. 30"
              value={targetDuration}
              onChange={(e) => setTargetDuration(e.target.value)}
            />
            <Dropdown
              label="Script Parts"
              value={String(seriesPartCount)}
              onChange={(val) => {
                const n = Number(val) || 1;
                setSeriesPartCount(n);
                if (n > 1) {
                  setPartTexts((prev) => {
                    const next = Array.from({ length: n }, (_, i) => prev[i] ?? "");
                    if (!next[0] && content.trim()) next[0] = content;
                    return next;
                  });
                }
              }}
              options={[
                { value: "1", label: "Single Script (1)" },
                { value: "2", label: "2 Continuous Parts" },
                { value: "3", label: "3 Continuous Parts" },
                { value: "4", label: "4 Continuous Parts" },
                { value: "5", label: "5 Continuous Parts" },
              ]}
            />
          </div>

          {seriesPartCount === 1 ? (
            <Textarea
              label="Script Text (Malayalam / Tamil / English)"
              rows={6}
              placeholder="Write or paste the radio script here..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {Array.from({ length: seriesPartCount }, (_, idx) => {
                const partText = partTexts[idx] ?? "";
                const partSec = estimateReadingDurationSeconds(partText, language);
                return (
                  <div
                    key={idx}
                    className="space-y-1.5 rounded-xl border border-white/[0.07] bg-[#16181D] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">
                        Part {idx + 1} of {seriesPartCount}
                      </span>
                      <span className="font-mono text-[11px] text-orange-300">
                        {formatDuration(partSec)}
                      </span>
                    </div>
                    <Textarea
                      rows={3}
                      placeholder={
                        idx === 0
                          ? "Part 1 opening & hook..."
                          : idx === seriesPartCount - 1
                            ? `Part ${idx + 1} continuation & wrap-up...`
                            : `Part ${idx + 1} continuation from Part ${idx}...`
                      }
                      value={partText}
                      onChange={(e) => {
                        const next = [...partTexts];
                        next[idx] = e.target.value;
                        setPartTexts(next);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {(() => {
        const meta = confirmAction
          ? {
            archive: {
              title: "Archive this script?",
              description: `"${confirmAction.script.title}" will move to the Archived tab so you can restore it anytime.`,
              confirmLabel: "Archive Script",
              variant: "danger" as const,
              loading: archiveMutation.isPending,
              onConfirm: () => archiveMutation.mutate(confirmAction.script.id),
            },
            restore: {
              title: "Restore this script?",
              description: `"${confirmAction.script.title}" will be restored back to your Active Script Library.`,
              confirmLabel: "Restore Script",
              variant: "primary" as const,
              loading: unarchiveMutation.isPending,
              onConfirm: () => unarchiveMutation.mutate(confirmAction.script.id),
            },
            delete: {
              title: "Delete script permanently?",
              description: `This will permanently delete "${confirmAction.script.title}", all revision history, and any generated audio files. This cannot be undone.`,
              confirmLabel: "Delete Permanently",
              variant: "danger" as const,
              loading: deleteMutation.isPending,
              onConfirm: () => deleteMutation.mutate(confirmAction.script.id),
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

      <VoiceSynthesisModal
        open={Boolean(quickVoiceScriptId) || batchVoiceScriptIds.length > 0}
        onClose={() => {
          setQuickVoiceScriptId(null);
          setBatchVoiceScriptIds([]);
        }}
        initialScriptId={quickVoiceScriptId ?? ""}
        initialScriptIds={batchVoiceScriptIds.length > 0 ? batchVoiceScriptIds : undefined}
      />

      {/* Generated Audio Preview Modal */}
      <Modal
        open={Boolean(previewState)}
        onClose={() => setPreviewState(null)}
        size="md"
        title={previewState?.script.title ?? "Audio Preview"}
        description={
          previewState
            ? `${previewState.audio.voice_name} · ${previewState.audio.file_format.toUpperCase()} (${Math.max(1, Math.round(previewState.audio.file_size_bytes / 1024))} KB)`
            : undefined
        }
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            {previewState ? (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<AudioLines className="h-3.5 w-3.5" />}
                onClick={() => {
                  const id = previewState.script.id;
                  setPreviewState(null);
                  setQuickVoiceScriptId(id);
                }}
              >
                New Voice Take
              </Button>
            ) : (
              <span />
            )}
            <Button variant="ghost" onClick={() => setPreviewState(null)}>
              Close
            </Button>
          </div>
        }
      >
        {previewState && (
          <AudioPreviewCard
            autoPlay
            title={previewState.script.title}
            language={previewState.script.language}
            revisionLabel={`Version v${previewState.audio.revision_number}`}
            durationSeconds={previewState.audio.duration_seconds}
            voiceName={previewState.audio.voice_name}
            streamUrl={`/api/v1/stations/${stationId}/audio/${previewState.audio.id}/stream`}
            onDownload={() => {
              window.location.href = `/api/v1/stations/${stationId}/audio/${previewState.audio.id}/download`;
            }}
          />
        )}
      </Modal>
    </div>
  );
}
