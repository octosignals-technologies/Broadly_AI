import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, Clock, Copy, FileText, Mic, Plus, Search, Send } from "lucide-react";
import {
  Alert,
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
  LANGUAGE_OPTIONS,
  RevisionSourceType,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptDetailOut,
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

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>(activeStation?.default_language ?? "ml");
  const [contentType, setContentType] = useState<ScriptContentType>("rj_link");
  const [sourceType, setSourceType] = useState<RevisionSourceType>("manual");
  const [topic, setTopic] = useState("");
  const [targetDuration, setTargetDuration] = useState("");
  const [content, setContent] = useState("");

  const [archiveTarget, setArchiveTarget] = useState<ScriptSummaryOut | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [quickVoiceScriptId, setQuickVoiceScriptId] = useState<string | null>(null);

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

  const scriptsQuery = useQuery({
    queryKey: ["scripts", stationId, searchQuery, languageFilter, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (languageFilter) params.set("language", languageFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (statusFilter === "archived") params.set("include_archived", "true");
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
      const created = await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          language,
          content_type: contentType,
          source_type: sourceType,
          topic: topic.trim() || null,
          target_duration_seconds: parsedTarget && parsedTarget >= 5 ? parsedTarget : null,
          content: normalizeScriptText(content),
        }),
      });
      if (nextStep === "submit") {
        return apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${created.id}/submit`, {
          method: "POST",
          body: JSON.stringify({ note: null }),
        });
      }
      return created;
    },
    onSuccess: async (created, nextStep) => {
      setCreateOpen(false);
      setTitle("");
      setTopic("");
      setTargetDuration("");
      setContent("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
      if (nextStep === "voice") {
        toast({
          title: "Script saved! Choose voice",
          description: `${created.title} (Rev v1) ready for synthesis.`,
          variant: "success",
        });
        setQuickVoiceScriptId(created.id);
        return;
      }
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
        description: `"${archived.title}" moved to archive.`,
        variant: "info",
      });
      setArchiveTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["scripts", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Archive failed",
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

  const liveEstSeconds = estimateReadingDurationSeconds(content, language);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Script Library</h1>
          <p className="text-xs text-zinc-400">
            Create, paste, review, and version Malayalam, Tamil & English scripts ready for voice generation.
          </p>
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
              placeholder="All statuses"
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as ScriptStatus | "")}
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
              data={scriptsQuery.data ?? []}
              loading={scriptsQuery.isLoading}
              rowKey={(s) => s.id}
              onRowClick={(s) => navigate(`/scripts/${s.id}`)}
              emptyTitle="No scripts match your filters"
              emptyDescription="Write a manual script or paste an existing script to convert into audio."
              emptyAction={
                <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setCreateOpen(true)}>
                  Create Script
                </Button>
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
                  header: "Rev",
                  render: (s) => (
                    <span className="font-mono text-xs text-zinc-300">
                      v{s.current_revision_number}
                    </span>
                  ),
                },
                {
                  key: "duration",
                  header: "Est. Time",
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
                        {!s.is_archived && (
                          <Button
                            size="icon"
                            variant="secondary"
                            title="Generate or preview voice audio"
                            aria-label="Generate voice audio"
                            leftIcon={<Mic className="h-3.5 w-3.5" />}
                            onClick={() => setQuickVoiceScriptId(s.id)}
                          />
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Duplicate script"
                          aria-label="Duplicate script"
                          leftIcon={<Copy className="h-3.5 w-3.5" />}
                          loading={duplicateMutation.isPending && duplicateMutation.variables === s.id}
                          onClick={() => duplicateMutation.mutate(s.id)}
                        />
                        {!s.is_archived && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Archive script"
                            aria-label="Archive script"
                            leftIcon={<Archive className="h-3.5 w-3.5" />}
                            onClick={() => setArchiveTarget(s)}
                          />
                        )}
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
        description="Creates a managed script record with immutable Revision v1."
        footer={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-orange-300">
              <Clock className="h-3.5 w-3.5" />
              Est. On-Air: {formatDuration(liveEstSeconds)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                loading={createMutation.isPending && createMutation.variables === "draft"}
                disabled={!title.trim() || !content.trim()}
                onClick={() => createMutation.mutate("draft")}
              >
                Save Script (v1)
              </Button>
              {canQuickVoiceCreate ? (
                <Button
                  loading={createMutation.isPending && createMutation.variables === "voice"}
                  disabled={!title.trim() || !content.trim()}
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  onClick={() => createMutation.mutate("voice")}
                >
                  Save & Voice
                </Button>
              ) : (
                <Button
                  loading={createMutation.isPending && createMutation.variables === "submit"}
                  disabled={!title.trim() || !content.trim()}
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                  onClick={() => createMutation.mutate("submit")}
                >
                  Save & Submit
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Topic / Context (Optional)"
              placeholder="Morning commute update for Kochi"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <Input
              label="Target Duration in Seconds (Optional)"
              type="number"
              min={5}
              max={7200}
              placeholder="e.g. 30"
              value={targetDuration}
              onChange={(e) => setTargetDuration(e.target.value)}
            />
          </div>

          <Textarea
            label="Script Text (Malayalam / Tamil / English)"
            rows={6}
            placeholder="Write or paste the radio script here..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget.id)}
        loading={archiveMutation.isPending}
        title="Archive this script?"
        description={`"${archiveTarget?.title ?? ""}" will be moved out of the active library while preserving its revision history.`}
        confirmLabel="Archive Script"
        variant="danger"
      />

      <VoiceSynthesisModal
        open={Boolean(quickVoiceScriptId)}
        onClose={() => setQuickVoiceScriptId(null)}
        initialScriptId={quickVoiceScriptId ?? ""}
      />
    </div>
  );
}
