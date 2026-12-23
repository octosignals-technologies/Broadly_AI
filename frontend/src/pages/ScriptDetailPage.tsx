import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Headphones,
  History,
  MessageSquare,
  MessageSquareWarning,
  Mic,
  Pencil,
  Save,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  ActionMenu,
  Alert,
  AudioPreviewCard,
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmModal,
  Dropdown,
  Input,
  Modal,
  PageLoader,
  Textarea,
  useToast,
} from "@/components/ui";
import { VoiceSynthesisModal } from "@/components/voice/VoiceSynthesisModal";
import { useAuth } from "@/contexts/AuthContext";
import {
  AIScriptTransformResponse,
  apiFetch,
  ApiError,
  AudioAssetOut,
  LANGUAGE_OPTIONS,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptDetailOut,
  ScriptReviewOut,
  ScriptRevisionOut,
  SupportedLanguage,
  TransformAction,
} from "@/lib/api";
import { estimateReadingDurationSeconds, normalizeScriptText } from "@/lib/malayalam";
import {
  formatDuration,
  getContentTypeLabel,
  getLanguageLabel,
  getScriptStatusMeta,
} from "@/lib/scriptFormat";

export function ScriptDetailPage() {
  const { scriptId } = useParams<{ scriptId: string }>();
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isReviewer =
    activeStation?.role === "station_admin" || activeStation?.role === "reviewer";

  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>("ml");
  const [contentType, setContentType] = useState<ScriptContentType>("rj_link");
  const [topic, setTopic] = useState("");
  const [targetDuration, setTargetDuration] = useState("");
  const [content, setContent] = useState("");
  const [changeNote, setChangeNote] = useState("");

  const [inspectRevision, setInspectRevision] = useState<ScriptRevisionOut | null>(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"archive" | "restore" | "delete" | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  // AI Transform modal state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiAction, setAiAction] = useState<TransformAction>("conversational");
  const [aiTargetLang, setAiTargetLang] = useState<SupportedLanguage>("en");
  const [aiInstructions, setAiInstructions] = useState("");
  const [aiPreview, setAiPreview] = useState<AIScriptTransformResponse | null>(null);
  const [appliedAiModel, setAppliedAiModel] = useState<string | null>(null);

  // Review workflow modal state
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitNote, setSubmitNote] = useState("");
  const [reviewAction, setReviewAction] = useState<"approve" | "request_changes" | "reject" | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"audio" | "reviews" | "history">("audio");

  const scriptQuery = useQuery({
    queryKey: ["script", stationId, scriptId],
    queryFn: () => apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}`),
    enabled: Boolean(stationId && scriptId),
  });

  const reviewsQuery = useQuery({
    queryKey: ["script-reviews", stationId, scriptId],
    queryFn: () => apiFetch<ScriptReviewOut[]>(`/stations/${stationId}/scripts/${scriptId}/reviews`),
    enabled: Boolean(stationId && scriptId),
  });

  const audioQuery = useQuery({
    queryKey: ["script-audio", stationId, scriptId],
    queryFn: () => apiFetch<AudioAssetOut[]>(`/stations/${stationId}/audio?script_id=${scriptId}`),
    enabled: Boolean(stationId && scriptId),
  });

  useEffect(() => {
    const s = scriptQuery.data;
    if (!s) return;
    setTitle(s.title);
    setLanguage(s.language);
    setContentType(s.content_type);
    setTopic(s.topic ?? "");
    setTargetDuration(s.target_duration_seconds ? String(s.target_duration_seconds) : "");
    setContent(s.current_content);
    setChangeNote("");
    setAppliedAiModel(null);
  }, [scriptQuery.data]);

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["script", stationId, scriptId] });
    await queryClient.invalidateQueries({ queryKey: ["script-reviews", stationId, scriptId] });
    await queryClient.invalidateQueries({ queryKey: ["scripts", stationId] });
    await queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] });
    await queryClient.invalidateQueries({ queryKey: ["notifications", stationId] });
  };

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!stationId || !scriptId) throw new Error("Missing context");
      const parsedTarget = targetDuration.trim() ? Number(targetDuration) : null;
      return apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          language,
          content_type: contentType,
          topic: topic.trim() || null,
          target_duration_seconds: parsedTarget && parsedTarget >= 5 ? parsedTarget : null,
          content: normalizeScriptText(content),
          source_type: appliedAiModel ? "ai_draft" : "manual",
          ai_model_used: appliedAiModel,
          change_note: changeNote.trim() || null,
        }),
      });
    },
    onSuccess: async (updated) => {
      toast({
        title: "Script saved",
        description: `Current version: Rev v${updated.current_revision_number}`,
        variant: "success",
      });
      setDetailsModalOpen(false);
      await invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/submit`, {
        method: "POST",
        body: JSON.stringify({ note: submitNote.trim() || null }),
      }),
    onSuccess: async () => {
      toast({
        title: "Submitted for review",
        description: "Station reviewers have been notified.",
        variant: "success",
      });
      setSubmitModalOpen(false);
      setSubmitNote("");
      await invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Submission failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: "approve" | "request_changes" | "reject") =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          comment: reviewComment.trim() || null,
        }),
      }),
    onSuccess: async (_res, decision) => {
      toast({
        title:
          decision === "approve"
            ? "Script approved"
            : decision === "request_changes"
              ? "Changes requested"
              : "Script rejected",
        variant: decision === "approve" ? "success" : "info",
      });
      setReviewAction(null);
      setReviewComment("");
      await invalidateAll();
    },
    onError: (err) => {
      toast({
        title: "Review failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: () =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/duplicate`, {
        method: "POST",
      }),
    onSuccess: async (copy) => {
      toast({
        title: "Script duplicated",
        description: `Opened "${copy.title}".`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["scripts", stationId] });
      navigate(`/scripts/${copy.id}`);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/stations/${stationId}/scripts/${scriptId}/archive`, {
        method: "POST",
      }),
    onSuccess: async () => {
      toast({ title: "Script archived", variant: "info" });
      setConfirmAction(null);
      await invalidateAll();
    },
  });

  const unarchiveMutation = useMutation({
    mutationFn: () =>
      apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${scriptId}/unarchive`, {
        method: "POST",
      }),
    onSuccess: async () => {
      toast({ title: "Script restored from archive", variant: "success" });
      setConfirmAction(null);
      await invalidateAll();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/stations/${stationId}/scripts/${scriptId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      toast({ title: "Script permanently deleted", variant: "info" });
      setConfirmAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["voice-jobs", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
      navigate("/scripts");
    },
    onError: (err) => {
      toast({
        title: "Delete failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const aiTransformMutation = useMutation({
    mutationFn: () =>
      apiFetch<AIScriptTransformResponse>(`/stations/${stationId}/scripts/${scriptId}/ai-transform`, {
        method: "POST",
        body: JSON.stringify({
          action: aiAction,
          source_text: normalizeScriptText(content),
          target_language: aiAction === "translate" ? aiTargetLang : language,
          target_duration_seconds: targetDuration ? Number(targetDuration) : null,
          instructions: aiInstructions.trim() || null,
        }),
      }),
    onSuccess: (res) => {
      setAiPreview(res);
      toast({
        title: "AI draft suggestion ready",
        description: "Review and click Apply to Editor if you want to keep it.",
        variant: "info",
      });
    },
    onError: (err) => {
      toast({
        title: "AI transform failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  if (scriptQuery.isLoading) {
    return <PageLoader label="Loading script and revision history..." />;
  }

  if (scriptQuery.isError || !scriptQuery.data) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link to="/scripts">
          <Button size="sm" variant="ghost" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            Back to Scripts
          </Button>
        </Link>
        <Alert variant="error" title="Unable to load script">
          {scriptQuery.error instanceof Error ? scriptQuery.error.message : "Script not found."}
        </Alert>
      </div>
    );
  }

  const script = scriptQuery.data;
  const statusMeta = getScriptStatusMeta(script.status);
  const normalizedContent = normalizeScriptText(content).trim();
  const contentChanged = normalizedContent !== script.current_content.trim();
  const estSeconds = estimateReadingDurationSeconds(content, language);

  const canSubmit =
    !script.is_archived &&
    !contentChanged &&
    ["draft", "changes_requested", "rejected"].includes(script.status);

  const canReview =
    isReviewer &&
    !script.is_archived &&
    !contentChanged &&
    ["draft", "submitted", "in_review", "changes_requested", "rejected"].includes(script.status);

  const isApprovedStage = ["approved", "audio_generated"].includes(script.status);
  const audioCount = (audioQuery.data ?? []).length;
  const reviewCount = (reviewsQuery.data ?? []).length;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Compact Header */}
      <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/scripts"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-400 transition hover:bg-white/[0.05] hover:text-zinc-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Scripts
            </Link>
            <span className="text-zinc-600">/</span>
            <Badge variant={statusMeta.variant} dot>
              {statusMeta.label}
            </Badge>
            <Badge variant="neutral">Rev v{script.current_revision_number}</Badge>
            <span className="text-[11px] text-zinc-500">
              Updated {new Date(script.updated_at).toLocaleString()}
            </span>
          </div>
          <h1 className="malayalam-text truncate text-lg font-semibold text-zinc-100">
            {script.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReview && (
            <Button
              size="sm"
              variant={isApprovedStage ? "secondary" : "primary"}
              leftIcon={<Check className="h-3.5 w-3.5" />}
              loading={reviewMutation.isPending && reviewMutation.variables === "approve"}
              onClick={() => reviewMutation.mutate("approve")}
            >
              Approve
            </Button>
          )}
          {canSubmit && (
            <Button
              size="sm"
              variant={canReview ? "secondary" : "primary"}
              leftIcon={<Send className="h-3.5 w-3.5" />}
              onClick={() => setSubmitModalOpen(true)}
            >
              Submit for Review
            </Button>
          )}
          {!script.is_archived && (
            <Button
              size="sm"
              variant={isApprovedStage || (!canReview && !canSubmit) ? "primary" : "secondary"}
              leftIcon={<Mic className="h-3.5 w-3.5" />}
              onClick={() => setVoiceModalOpen(true)}
            >
              Generate Voice
            </Button>
          )}
          <div className="hidden h-5 w-px bg-white/[0.08] sm:block" />
          <ActionMenu
            items={[
              {
                id: "duplicate",
                label: "Duplicate Script",
                icon: <Copy className="h-3.5 w-3.5" />,
                onClick: () => duplicateMutation.mutate(),
              },
              ...(script.is_archived
                ? [
                    {
                      id: "restore",
                      label: "Restore from Archive",
                      icon: <ArchiveRestore className="h-3.5 w-3.5" />,
                      onClick: () => setConfirmAction("restore"),
                    },
                  ]
                : [
                    {
                      id: "archive",
                      label: "Archive Script",
                      icon: <Archive className="h-3.5 w-3.5" />,
                      dividerBefore: true,
                      onClick: () => setConfirmAction("archive"),
                    },
                  ]),
              {
                id: "delete",
                label: "Delete Permanently",
                icon: <Trash2 className="h-3.5 w-3.5" />,
                variant: "danger",
                dividerBefore: script.is_archived,
                onClick: () => setConfirmAction("delete"),
              },
            ]}
          />
        </div>
      </div>

      {script.status === "changes_requested" && (
        <Alert variant="warning" title="Changes Requested by Reviewer">
          Review the feedback under Reviews, update the script below, save a new revision, and resubmit.
        </Alert>
      )}

      {script.status === "approved" && contentChanged && (
        <Alert variant="warning" title="Editing an Approved Script">
          Saving text changes creates a new immutable revision (v{script.current_revision_number + 1}) and resets review status to Draft.
        </Alert>
      )}

      {script.is_archived && (
        <Alert
          variant="info"
          title="Archived Script"
          action={
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />}
              onClick={() => setConfirmAction("restore")}
            >
              Restore Script
            </Button>
          }
        >
          This script is archived and read-only. Restore it to edit/generate audio again, or copy it to create a new draft.
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Main Writing Workspace */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CardTitle>Script Editor</CardTitle>
              {contentChanged && !script.is_archived && (
                <Badge variant="brand">Unsaved edits</Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {script.target_duration_seconds && (
                <span className="font-mono text-zinc-400">
                  Target {formatDuration(script.target_duration_seconds)}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-1 font-mono font-medium tabular-nums text-orange-300">
                <Clock className="h-3 w-3" />
                Est. {formatDuration(estSeconds)}
              </span>
              {!script.is_archived && (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Sparkles className="h-3.5 w-3.5 text-orange-400" />}
                  onClick={() => {
                    setAiPreview(null);
                    setAiModalOpen(true);
                  }}
                >
                  AI Assist
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-3.5">
            {/* Compact Read-Only Script Metadata Strip (Edit via Modal) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#16181D] px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge variant="brand">
                  {getLanguageLabel(language)} ({language.toUpperCase()})
                </Badge>
                <Badge variant="neutral">{getContentTypeLabel(contentType)}</Badge>
                {topic && <span className="truncate text-zinc-400">· {topic}</span>}
              </div>
              {!script.is_archived && (
                <Button
                  size="icon"
                  variant="ghost"
                  title="Edit script details"
                  aria-label="Edit script details"
                  leftIcon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => setDetailsModalOpen(true)}
                />
              )}
            </div>

            <Textarea
              label="Broadcast Script"
              rows={13}
              className="text-[15px] leading-relaxed"
              disabled={script.is_archived}
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />

            {contentChanged && !script.is_archived && (
              <Input
                label="Revision Change Note (Optional)"
                placeholder="Short note describing what changed in this revision..."
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
              />
            )}
          </CardContent>

          {!script.is_archived && (
            <CardFooter className="justify-between">
              <span className="text-xs text-zinc-400">
                {contentChanged
                  ? `Saving creates immutable Revision v${script.current_revision_number + 1}`
                  : "All text changes saved to current revision."}
              </span>
              <Button
                loading={updateMutation.isPending}
                disabled={!title.trim() || !normalizedContent}
                leftIcon={<Save className="h-3.5 w-3.5" />}
                onClick={() => updateMutation.mutate()}
              >
                {contentChanged ? `Save as Rev v${script.current_revision_number + 1}` : "Save Details"}
              </Button>
            </CardFooter>
          )}
        </Card>

        {/* Unified Tabbed Studio Inspector */}
        <Card className="lg:col-span-4">
          <div className="grid grid-cols-3 border-b border-white/[0.06] bg-white/[0.02] p-1">
            {[
              { id: "audio" as const, label: "Audio", count: audioCount, icon: Headphones },
              { id: "reviews" as const, label: "Reviews", count: reviewCount, icon: MessageSquare },
              { id: "history" as const, label: "History", count: script.revisions.length, icon: History },
            ].map(({ id, label, count, icon: Icon }) => {
              const active = inspectorTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInspectorTab(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition ${active
                    ? "bg-[#1F2127] text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                    }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-orange-400" : "text-zinc-500"}`} />
                  <span>{label}</span>
                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-300">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {inspectorTab === "audio" && (
            <CardContent className="space-y-3">
              {audioCount === 0 ? (
                <div className="space-y-3 py-4 text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-orange-400">
                    <Headphones className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-zinc-200">No audio takes yet</p>
                    <p className="text-xs text-zinc-400">
                      Convert this script into spoken audio in Voice Studio.
                    </p>
                  </div>
                  {!script.is_archived && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        size="sm"
                        leftIcon={<Mic className="h-3.5 w-3.5" />}
                        onClick={() => setVoiceModalOpen(true)}
                      >
                        Quick Voice
                      </Button>
                      <Link to={`/voice-studio?scriptId=${script.id}`} className="inline-block">
                        <Button size="sm" variant="secondary">
                          Open Voice Studio
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              ) : (
                (audioQuery.data ?? []).map((asset) => (
                  <AudioPreviewCard
                    key={asset.id}
                    title={asset.title}
                    subtitle={`${asset.file_format.toUpperCase()} · ${asset.voice_name}`}
                    language={asset.language}
                    revisionLabel={`v${asset.revision_number ?? script.current_revision_number}`}
                    durationSeconds={asset.duration_seconds}
                    voiceName={asset.voice_name}
                    streamUrl={`/api/v1/stations/${stationId}/audio/${asset.id}/stream`}
                    onDownload={() => {
                      window.location.href = `/api/v1/stations/${stationId}/audio/${asset.id}/download`;
                    }}
                  />
                ))
              )}
            </CardContent>
          )}

          {inspectorTab === "reviews" && (
            <CardContent className="p-0">
              {canReview && (
                <div className="space-y-2 border-b border-white/[0.06] bg-white/[0.02] p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Editorial Decision (Rev v{script.current_revision_number})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setReviewComment("");
                        setReviewAction("approve");
                      }}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<MessageSquareWarning className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setReviewComment("");
                        setReviewAction("request_changes");
                      }}
                    >
                      Changes
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setReviewComment("");
                        setReviewAction("reject");
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )}

              {reviewCount === 0 ? (
                <p className="p-4 text-xs text-zinc-400">
                  No review events recorded yet. Approve directly or submit for review.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {(reviewsQuery.data ?? []).map((r) => (
                    <div key={r.id} className="space-y-1 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            r.decision === "approved"
                              ? "approved"
                              : r.decision === "changes_requested"
                                ? "changes"
                                : r.decision === "rejected"
                                  ? "failed"
                                  : "review"
                          }
                        >
                          {r.decision.replace("_", " ")}
                        </Badge>
                        <span className="font-mono text-[11px] text-zinc-500">
                          v{r.revision_number}
                        </span>
                      </div>
                      {r.comment && <p className="text-xs text-zinc-200">{r.comment}</p>}
                      <p className="text-[11px] text-zinc-500">
                        {r.actor_name || "Station Member"} ·{" "}
                        {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          )}

          {inspectorTab === "history" && (
            <CardContent className="p-0">
              <div className="divide-y divide-white/[0.06]">
                {script.revisions.map((rev) => {
                  const isCurrent = rev.id === script.current_revision_id;
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => setInspectRevision(rev)}
                      className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-zinc-100">
                            v{rev.revision_number}
                          </span>
                          {isCurrent && <Badge variant="brand">Current</Badge>}
                          <Badge variant="neutral">{rev.source_type}</Badge>
                        </div>
                        <p className="truncate text-xs text-zinc-400">
                          {rev.change_note || "Script snapshot"}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          {new Date(rev.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-zinc-400">
                        {formatDuration(rev.estimated_duration_seconds)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          )}
        </Card>
      </div>

      {/* Submit for Review Modal */}
      <Modal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        size="sm"
        title={`Submit Rev v${script.current_revision_number} for Review`}
        description="Notifies station reviewers so this script can be approved for audio generation."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSubmitModalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={submitMutation.isPending}
              leftIcon={<Send className="h-3.5 w-3.5" />}
              onClick={() => submitMutation.mutate()}
            >
              Submit Script
            </Button>
          </>
        }
      >
        <Textarea
          label="Note for Reviewer (Optional)"
          rows={3}
          placeholder="Any pronunciation or timing context..."
          value={submitNote}
          onChange={(e) => setSubmitNote(e.target.value)}
        />
      </Modal>

      {/* Review Decision Modal */}
      <Modal
        open={Boolean(reviewAction)}
        onClose={() => setReviewAction(null)}
        size="sm"
        title={
          reviewAction === "approve"
            ? `Approve Rev v${script.current_revision_number}`
            : reviewAction === "request_changes"
              ? `Request Changes on Rev v${script.current_revision_number}`
              : `Reject Rev v${script.current_revision_number}`
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewAction(null)}>
              Cancel
            </Button>
            {reviewAction && (
              <Button
                variant={reviewAction === "reject" ? "danger" : "primary"}
                loading={reviewMutation.isPending}
                onClick={() => reviewMutation.mutate(reviewAction)}
              >
                Confirm
              </Button>
            )}
          </>
        }
      >
        <Textarea
          label={
            reviewAction === "approve"
              ? "Approval Note (Optional)"
              : "Feedback Comment (Required)"
          }
          rows={3}
          placeholder="Add notes for the RJ..."
          value={reviewComment}
          onChange={(e) => setReviewComment(e.target.value)}
        />
      </Modal>

      {/* Revision Snapshot Viewer Modal */}
      <Modal
        open={Boolean(inspectRevision)}
        onClose={() => setInspectRevision(null)}
        size="lg"
        title={inspectRevision ? `Revision v${inspectRevision.revision_number} Snapshot` : "Revision"}
        description={
          inspectRevision
            ? `${inspectRevision.change_note || "Saved revision"} · Est. ${formatDuration(inspectRevision.estimated_duration_seconds)}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setInspectRevision(null)}>
              Close
            </Button>
            {inspectRevision && !script.is_archived && inspectRevision.id !== script.current_revision_id && (
              <Button
                variant="secondary"
                onClick={() => {
                  setContent(inspectRevision.content);
                  setChangeNote(`Restored from v${inspectRevision.revision_number}`);
                  setInspectRevision(null);
                  toast({
                    title: `Loaded v${inspectRevision.revision_number} into editor`,
                    description: "Click Save to create a new revision with this text.",
                    variant: "info",
                  });
                }}
              >
                Load into Editor
              </Button>
            )}
          </>
        }
      >
        <div className="rounded-lg border border-white/[0.08] bg-[#16181D] p-4">
          <p className="malayalam-text whitespace-pre-wrap text-sm text-zinc-100">
            {inspectRevision?.content}
          </p>
        </div>
      </Modal>

      {(() => {
        const meta = confirmAction
          ? {
              archive: {
                title: "Archive this script?",
                description:
                  "Archived scripts become read-only while keeping all revisions intact. You can restore it anytime.",
                confirmLabel: "Archive",
                variant: "danger" as const,
                loading: archiveMutation.isPending,
                onConfirm: () => archiveMutation.mutate(),
              },
              restore: {
                title: "Restore this script?",
                description: `"${script.title}" will be restored back to your Active Script Library.`,
                confirmLabel: "Restore Script",
                variant: "primary" as const,
                loading: unarchiveMutation.isPending,
                onConfirm: () => unarchiveMutation.mutate(),
              },
              delete: {
                title: "Delete script permanently?",
                description: `This permanently removes "${script.title}", all revision history, and any generated audio files.`,
                confirmLabel: "Delete Permanently",
                variant: "danger" as const,
                loading: deleteMutation.isPending,
                onConfirm: () => deleteMutation.mutate(),
              },
            }[confirmAction]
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

      {/* AI Script Assistant Transform Modal */}
      <Modal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        size="lg"
        title="AI Script Assistant — Improve or Adapt"
        description="AI suggestions are labeled as drafts and never overwrite your script until you click Apply."
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              {aiPreview ? `Est. ${formatDuration(aiPreview.estimated_duration_seconds)}` : ""}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setAiModalOpen(false)}>
                Close
              </Button>
              <Button
                variant="secondary"
                loading={aiTransformMutation.isPending}
                leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                onClick={() => aiTransformMutation.mutate()}
              >
                Run AI Assist
              </Button>
              {aiPreview && (
                <Button
                  onClick={() => {
                    setContent(aiPreview.content);
                    if (aiAction === "translate") {
                      setLanguage(aiTargetLang);
                    }
                    setChangeNote(`AI ${aiAction}`);
                    setAppliedAiModel(
                      aiPreview.is_mock_fallback ? "local_template" : "ai_assistant"
                    );
                    setAiModalOpen(false);
                    toast({
                      title: "Applied AI draft to editor",
                      description: "Click Save to persist it as a new revision.",
                      variant: "success",
                    });
                  }}
                >
                  Apply to Editor
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Action"
              value={aiAction}
              onChange={(val) => setAiAction(val as TransformAction)}
              options={[
                { value: "conversational", label: "Make More Conversational" },
                { value: "rewrite", label: "Rewrite Smoothly" },
                { value: "simplify", label: "Simplify for On-Air Read" },
                { value: "shorten", label: "Shorten Script" },
                { value: "expand", label: "Expand Script" },
                { value: "translate", label: "Adapt / Translate Language" },
                { value: "alt_openings_closings", label: "Alternative Openings & Closings" },
              ]}
            />
            {aiAction === "translate" && (
              <Dropdown
                label="Target Language"
                value={aiTargetLang}
                onChange={(val) => setAiTargetLang(val as SupportedLanguage)}
                options={LANGUAGE_OPTIONS.map((l) => ({
                  value: l.value,
                  label: l.label,
                  badge: l.badge,
                }))}
              />
            )}
            <Input
              label="Extra Instructions (Optional)"
              placeholder="e.g. Keep Kochi Metro mention intact"
              value={aiInstructions}
              onChange={(e) => setAiInstructions(e.target.value)}
            />
          </div>

          {aiPreview && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">AI Suggested Draft</span>
                <Badge variant="review">AI Draft — Inspect Before Saving</Badge>
              </div>
              <Textarea
                rows={7}
                value={aiPreview.content}
                onChange={(e) =>
                  setAiPreview({ ...aiPreview, content: e.target.value })
                }
              />
            </div>
          )}
        </div>
      </Modal>

      {/* Edit Script Metadata Modal */}
      <Modal
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        size="md"
        title="Edit Script Details"
        description="Update title, broadcast language, content category, and timing notes."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetailsModalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={updateMutation.isPending}
              disabled={!title.trim()}
              leftIcon={<Save className="h-3.5 w-3.5" />}
              onClick={() => updateMutation.mutate()}
            >
              Save Details
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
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
            <Input
              label="Target Duration (sec)"
              type="number"
              min={5}
              max={7200}
              value={targetDuration}
              onChange={(e) => setTargetDuration(e.target.value)}
            />
          </div>
          <Dropdown
            label="Content Type"
            searchable
            value={contentType}
            onChange={(val) => setContentType(val as ScriptContentType)}
            options={SCRIPT_CONTENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <Input
            label="Topic / Notes"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </div>
      </Modal>

      <VoiceSynthesisModal
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        initialScriptId={script.id}
        onCompleted={() => setInspectorTab("audio")}
      />
    </div>
  );
}
