import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, FlaskConical, LayoutTemplate, Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmModal,
  DataTable,
  Dropdown,
  Input,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  LANGUAGE_OPTIONS,
  PronunciationOut,
  PronunciationPreviewResponse,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptTemplateOut,
  SupportedLanguage,
} from "@/lib/api";
import { formatDuration, getContentTypeLabel } from "@/lib/scriptFormat";

export function StudioToolsPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const [tab, setTab] = useState<"pronunciations" | "templates">("pronunciations");

  // Pronunciation modals
  const [addRuleOpen, setAddRuleOpen] = useState(false);
  const [sourceTerm, setSourceTerm] = useState("");
  const [spokenReplacement, setSpokenReplacement] = useState("");
  const [ruleLang, setRuleLang] = useState<SupportedLanguage>(activeStation?.default_language ?? "ml");
  const [ruleNotes, setRuleNotes] = useState("");
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<PronunciationOut | null>(null);

  // Pronunciation test preview modal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLang, setPreviewLang] = useState<SupportedLanguage>("ml");
  const [previewSample, setPreviewSample] = useState(
    "നമസ്കാരം! Vyttila ജംഗ്ഷനിലും Edappally ഭാഗത്തും ചെറിയ തിരക്കുണ്ട്."
  );
  const [previewResult, setPreviewResult] = useState<PronunciationPreviewResponse | null>(null);

  // Template modals
  const [addTplOpen, setAddTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplLang, setTplLang] = useState<SupportedLanguage>(activeStation?.default_language ?? "ml");
  const [tplType, setTplType] = useState<ScriptContentType>("rj_link");
  const [tplDuration, setTplDuration] = useState("30");
  const [tplTopicHint, setTplTopicHint] = useState("");
  const [tplText, setTplText] = useState("");
  const [deleteTplTarget, setDeleteTplTarget] = useState<ScriptTemplateOut | null>(null);

  const pronQuery = useQuery({
    queryKey: ["pronunciations", stationId],
    queryFn: () => apiFetch<PronunciationOut[]>(`/stations/${stationId}/pronunciations`),
    enabled: Boolean(stationId),
  });

  const tplQuery = useQuery({
    queryKey: ["script-templates", stationId],
    queryFn: () => apiFetch<ScriptTemplateOut[]>(`/stations/${stationId}/templates`),
    enabled: Boolean(stationId),
  });

  const createRuleMutation = useMutation({
    mutationFn: () =>
      apiFetch<PronunciationOut>(`/stations/${stationId}/pronunciations`, {
        method: "POST",
        body: JSON.stringify({
          source_term: sourceTerm.trim(),
          spoken_replacement: spokenReplacement.trim(),
          language: ruleLang,
          notes: ruleNotes.trim() || null,
        }),
      }),
    onSuccess: async (created) => {
      toast({
        title: "Pronunciation rule saved",
        description: `"${created.source_term}" → "${created.spoken_replacement}"`,
        variant: "success",
      });
      setAddRuleOpen(false);
      setSourceTerm("");
      setSpokenReplacement("");
      setRuleNotes("");
      await queryClient.invalidateQueries({ queryKey: ["pronunciations", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Could not save rule",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: (entry: PronunciationOut) =>
      apiFetch<PronunciationOut>(`/stations/${stationId}/pronunciations/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !entry.is_active }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["pronunciations", stationId] }),
  });

  const deleteRuleMutation = useMutation({
    mutationFn: (entryId: string) =>
      apiFetch<void>(`/stations/${stationId}/pronunciations/${entryId}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Pronunciation rule removed", variant: "info" });
      setDeleteRuleTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["pronunciations", stationId] });
    },
  });

  const previewMutation = useMutation({
    mutationFn: () =>
      apiFetch<PronunciationPreviewResponse>(`/stations/${stationId}/pronunciations/preview`, {
        method: "POST",
        body: JSON.stringify({ language: previewLang, text: previewSample }),
      }),
    onSuccess: (res) => setPreviewResult(res),
  });

  const createTplMutation = useMutation({
    mutationFn: () =>
      apiFetch<ScriptTemplateOut>(`/stations/${stationId}/templates`, {
        method: "POST",
        body: JSON.stringify({
          name: tplName.trim(),
          language: tplLang,
          content_type: tplType,
          default_duration_seconds: Math.min(600, Math.max(5, Number(tplDuration) || 30)),
          topic_hint: tplTopicHint.trim() || null,
          template_text: tplText,
        }),
      }),
    onSuccess: async (created) => {
      toast({
        title: "Script template created",
        description: created.name,
        variant: "success",
      });
      setAddTplOpen(false);
      setTplName("");
      setTplTopicHint("");
      setTplText("");
      await queryClient.invalidateQueries({ queryKey: ["script-templates", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Failed to save template",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const deleteTplMutation = useMutation({
    mutationFn: (templateId: string) =>
      apiFetch<void>(`/stations/${stationId}/templates/${templateId}`, { method: "DELETE" }),
    onSuccess: async () => {
      toast({ title: "Template deleted", variant: "info" });
      setDeleteTplTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["script-templates", stationId] });
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Studio Kit</h1>
          <p className="text-xs text-zinc-400">
            Configure station pronunciation overrides for Malayalam/Tamil/Manglish TTS and reusable script templates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "pronunciations" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<FlaskConical className="h-3.5 w-3.5" />}
                onClick={() => {
                  setPreviewResult(null);
                  setPreviewOpen(true);
                }}
              >
                Test Preview
              </Button>
              <Button
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => setAddRuleOpen(true)}
              >
                Add Rule
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setAddTplOpen(true)}
            >
              New Template
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.07] pb-3">
        <Button
          size="sm"
          variant={tab === "pronunciations" ? "primary" : "ghost"}
          leftIcon={<BookOpen className="h-3.5 w-3.5" />}
          onClick={() => setTab("pronunciations")}
        >
          Pronunciation Dictionary
        </Button>
        <Button
          size="sm"
          variant={tab === "templates" ? "primary" : "ghost"}
          leftIcon={<LayoutTemplate className="h-3.5 w-3.5" />}
          onClick={() => setTab("templates")}
        >
          Script Templates
        </Button>
      </div>

      {tab === "pronunciations" && (
        <Card>
          <CardHeader>
            <CardTitle>Station Pronunciation Overrides</CardTitle>
            <CardDescription>
              Applied automatically before TTS synthesis while preserving original approved script revisions.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              className="rounded-none border-0"
              data={pronQuery.data ?? []}
              loading={pronQuery.isLoading}
              rowKey={(r) => r.id}
              emptyTitle="No pronunciation rules yet"
              emptyDescription="Map English/Manglish brand names or Kerala places to natural Malayalam spellings for cleaner voice output."
              emptyAction={
                <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAddRuleOpen(true)}>
                  Add Rule
                </Button>
              }
              columns={[
                {
                  key: "source",
                  header: "Written Term",
                  render: (r) => <span className="font-medium text-zinc-100">{r.source_term}</span>,
                },
                {
                  key: "spoken",
                  header: "Spoken As",
                  render: (r) => (
                    <span className="malayalam-text text-orange-300">{r.spoken_replacement}</span>
                  ),
                },
                {
                  key: "language",
                  header: "Lang",
                  render: (r) => <Badge variant="brand">{r.language.toUpperCase()}</Badge>,
                },
                {
                  key: "notes",
                  header: "Notes",
                  render: (r) => (
                    <span className="text-xs text-zinc-400">{r.notes || "—"}</span>
                  ),
                },
                {
                  key: "status",
                  header: "State",
                  render: (r) => (
                    <Badge variant={r.is_active ? "approved" : "neutral"} dot>
                      {r.is_active ? "Active" : "Paused"}
                    </Badge>
                  ),
                },
                {
                  key: "actions",
                  header: "Actions",
                  align: "right",
                  render: (r) => (
                    <div className="inline-flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => toggleRuleMutation.mutate(r)}
                      >
                        {r.is_active ? "Pause" : "Enable"}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Delete rule"
                        aria-label="Delete rule"
                        leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => setDeleteRuleTarget(r)}
                      />
                    </div>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {tab === "templates" && (
        <Card>
          <CardHeader>
            <CardTitle>Reusable Radio Templates</CardTitle>
            <CardDescription>
              Load structured Malayalam or English templates straight from the New Script modal.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              className="rounded-none border-0"
              data={tplQuery.data ?? []}
              loading={tplQuery.isLoading}
              rowKey={(t) => t.id}
              emptyTitle="No script templates yet"
              emptyDescription="Save standard traffic alerts, station IDs, or promo structures to reuse across broadcasts."
              emptyAction={
                <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAddTplOpen(true)}>
                  New Template
                </Button>
              }
              columns={[
                {
                  key: "name",
                  header: "Template",
                  render: (t) => (
                    <div>
                      <p className="font-medium text-zinc-100">{t.name}</p>
                      <p className="malayalam-text max-w-md truncate text-xs text-zinc-400">
                        {t.template_text}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "type",
                  header: "Category",
                  render: (t) => (
                    <span className="text-xs text-zinc-300">
                      {getContentTypeLabel(t.content_type)}
                    </span>
                  ),
                },
                {
                  key: "language",
                  header: "Lang",
                  render: (t) => <Badge variant="brand">{t.language.toUpperCase()}</Badge>,
                },
                {
                  key: "duration",
                  header: "Target",
                  render: (t) => (
                    <span className="font-mono text-xs text-zinc-300">
                      {formatDuration(t.default_duration_seconds)}
                    </span>
                  ),
                },
                {
                  key: "actions",
                  header: "Actions",
                  align: "right",
                  render: (t) => (
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Delete template"
                      aria-label="Delete template"
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setDeleteTplTarget(t)}
                    />
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {/* Add Pronunciation Modal */}
      <Modal
        open={addRuleOpen}
        onClose={() => setAddRuleOpen(false)}
        size="sm"
        title="Add Pronunciation Rule"
        description="Rewrites written words for clearer TTS pronunciation."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddRuleOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createRuleMutation.isPending}
              disabled={!sourceTerm.trim() || !spokenReplacement.trim()}
              onClick={() => createRuleMutation.mutate()}
            >
              Save Rule
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Written Term"
            placeholder="e.g. Vyttila"
            value={sourceTerm}
            onChange={(e) => setSourceTerm(e.target.value)}
          />
          <Input
            label="Spoken Replacement"
            placeholder="e.g. വൈറ്റില"
            value={spokenReplacement}
            onChange={(e) => setSpokenReplacement(e.target.value)}
          />
          <Dropdown
            label="Applies To Language"
            value={ruleLang}
            onChange={(v) => setRuleLang(v as SupportedLanguage)}
            options={LANGUAGE_OPTIONS.map((l) => ({
              value: l.value,
              label: l.label,
              badge: l.badge,
            }))}
          />
          <Input
            label="Notes (Optional)"
            placeholder="Location phonetic hint"
            value={ruleNotes}
            onChange={(e) => setRuleNotes(e.target.value)}
          />
        </div>
      </Modal>

      {/* Test Pronunciation Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        size="md"
        title="Test Pronunciation Rules"
        description="Preview the exact spoken text sent to Voice Studio."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreviewOpen(false)}>
              Close
            </Button>
            <Button
              loading={previewMutation.isPending}
              disabled={!previewSample.trim()}
              onClick={() => previewMutation.mutate()}
            >
              Run Preview
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Dropdown
            label="Language"
            value={previewLang}
            onChange={(v) => setPreviewLang(v as SupportedLanguage)}
            options={LANGUAGE_OPTIONS.map((l) => ({
              value: l.value,
              label: l.label,
              badge: l.badge,
            }))}
          />
          <Textarea
            label="Sample Script"
            rows={4}
            value={previewSample}
            onChange={(e) => setPreviewSample(e.target.value)}
          />
          {previewResult && (
            <Alert
              variant="info"
              title={`Spoken Output (${previewResult.replacements_applied} rule match)`}
            >
              <p className="malayalam-text mt-1 whitespace-pre-wrap text-xs text-zinc-100">
                {previewResult.spoken_text}
              </p>
            </Alert>
          )}
        </div>
      </Modal>

      {/* Add Script Template Modal */}
      <Modal
        open={addTplOpen}
        onClose={() => setAddTplOpen(false)}
        size="lg"
        title="New Script Template"
        description="Available immediately inside New Script when drafting broadcasts."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddTplOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createTplMutation.isPending}
              disabled={tplName.trim().length < 2 || tplText.trim().length < 5}
              onClick={() => createTplMutation.mutate()}
            >
              Save Template
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Template Name"
            placeholder="Morning Drive Traffic & Weather"
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <Dropdown
              label="Language"
              value={tplLang}
              onChange={(v) => setTplLang(v as SupportedLanguage)}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.shortLabel,
                badge: l.badge,
              }))}
            />
            <Dropdown
              label="Category"
              searchable
              value={tplType}
              onChange={(v) => setTplType(v as ScriptContentType)}
              options={SCRIPT_CONTENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <Input
              label="Default Duration (sec)"
              type="number"
              min={5}
              max={600}
              value={tplDuration}
              onChange={(e) => setTplDuration(e.target.value)}
            />
          </div>
          <Input
            label="Default Topic Hint (Optional)"
            placeholder="Traffic & weather briefing"
            value={tplTopicHint}
            onChange={(e) => setTplTopicHint(e.target.value)}
          />
          <Textarea
            label="Template Body"
            rows={6}
            placeholder="Write reusable placeholders like [Location], [Time]..."
            value={tplText}
            onChange={(e) => setTplText(e.target.value)}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteRuleTarget)}
        onClose={() => setDeleteRuleTarget(null)}
        onConfirm={() => deleteRuleTarget && deleteRuleMutation.mutate(deleteRuleTarget.id)}
        loading={deleteRuleMutation.isPending}
        title="Delete pronunciation rule?"
        description={`Remove "${deleteRuleTarget?.source_term ?? ""}" → "${deleteRuleTarget?.spoken_replacement ?? ""}"?`}
        confirmLabel="Delete"
        variant="danger"
      />

      <ConfirmModal
        open={Boolean(deleteTplTarget)}
        onClose={() => setDeleteTplTarget(null)}
        onConfirm={() => deleteTplTarget && deleteTplMutation.mutate(deleteTplTarget.id)}
        loading={deleteTplMutation.isPending}
        title="Delete script template?"
        description={`Remove template "${deleteTplTarget?.name ?? ""}"?`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
