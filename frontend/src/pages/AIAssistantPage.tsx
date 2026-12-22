import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Mic, Plus, Save, Send, SlidersHorizontal, Sparkles } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dropdown,
  EmptyState,
  Input,
  Modal,
  Textarea,
  useToast,
} from "@/components/ui";
import { VoiceSynthesisModal } from "@/components/voice/VoiceSynthesisModal";
import { useAuth } from "@/contexts/AuthContext";
import {
  AI_TONE_OPTIONS,
  AIProviderInfoOut,
  AIScriptGenerateResponse,
  apiFetch,
  ApiError,
  LANGUAGE_OPTIONS,
  SCRIPT_CONTENT_TYPE_OPTIONS,
  ScriptContentType,
  ScriptDetailOut,
  StationOut,
  SupportedLanguage,
} from "@/lib/api";
import { estimateReadingDurationSeconds, normalizeScriptText } from "@/lib/malayalam";
import { formatDuration } from "@/lib/scriptFormat";

export function AIAssistantPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isReviewer =
    activeStation?.role === "station_admin" || activeStation?.role === "reviewer";

  // Modal state for structured brief form
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [quickVoiceScriptId, setQuickVoiceScriptId] = useState<string | null>(null);

  // Prompt builder fields (inside modal)
  const [language, setLanguage] = useState<SupportedLanguage>(activeStation?.default_language ?? "ml");
  const [contentType, setContentType] = useState<ScriptContentType>("rj_link");
  const [tone, setTone] = useState("warm_conversational");
  const [topic, setTopic] = useState("");
  const [targetDuration, setTargetDuration] = useState("30");
  const [audience, setAudience] = useState("");
  const [keyPoints, setKeyPoints] = useState("");
  const [preservePhrases, setPreservePhrases] = useState("");
  const [referenceMaterial, setReferenceMaterial] = useState("");
  const [variations, setVariations] = useState("2");

  // Generated draft state
  const [genResult, setGenResult] = useState<AIScriptGenerateResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editableTitle, setEditableTitle] = useState("");
  const [editableDraft, setEditableDraft] = useState("");

  const providerQuery = useQuery({
    queryKey: ["ai-provider", stationId],
    queryFn: () => apiFetch<AIProviderInfoOut>(`/stations/${stationId}/ai/providers`),
    enabled: Boolean(stationId),
  });

  const stationQuery = useQuery({
    queryKey: ["station", stationId],
    queryFn: () => apiFetch<StationOut>(`/stations/${stationId}`),
    enabled: Boolean(stationId),
  });

  const generateMutation = useMutation({
    mutationFn: () => {
      if (!stationId) throw new Error("No active station");
      const dur = Math.min(600, Math.max(10, Number(targetDuration) || 30));
      return apiFetch<AIScriptGenerateResponse>(`/stations/${stationId}/ai/scripts/generate`, {
        method: "POST",
        body: JSON.stringify({
          language,
          content_type: contentType,
          topic: topic.trim(),
          target_duration_seconds: dur,
          tone,
          audience: audience.trim() || null,
          key_points: keyPoints.trim() || null,
          preserve_phrases: preservePhrases.trim() || null,
          reference_material: referenceMaterial.trim() || null,
          variations: Number(variations) || 1,
        }),
      });
    },
    onSuccess: (res) => {
      setGenResult(res);
      setSelectedIdx(0);
      setEditableDraft(res.drafts[0]?.content ?? "");
      setEditableTitle(topic.trim().slice(0, 120));
      setBriefModalOpen(false);
      toast({
        title: `Generated ${res.drafts.length} AI draft${res.drafts.length > 1 ? "s" : ""}`,
        description: "Review and customize before saving to your Script Library.",
        variant: "success",
      });
    },
    onError: (err) => {
      toast({
        title: "Generation failed",
        description: err instanceof ApiError ? err.message : "Unable to generate drafts",
        variant: "error",
      });
    },
  });

  const saveDraftMutation = useMutation({
    mutationFn: async (nextStep: "draft" | "submit" | "voice") => {
      if (!stationId || !genResult) throw new Error("No draft to save");
      const dur = Math.min(600, Math.max(10, Number(targetDuration) || 30));
      const created = await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts`, {
        method: "POST",
        body: JSON.stringify({
          title: editableTitle.trim() || topic.trim(),
          language,
          content_type: contentType,
          topic: topic.trim(),
          target_duration_seconds: dur,
          content: normalizeScriptText(editableDraft),
          source_type: "ai_draft",
          ai_model_used: genResult.is_mock_fallback ? "local_template" : "ai_assistant",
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
      ]);
      if (nextStep === "voice") {
        toast({
          title: "Saved! Choose a voice to generate audio",
          description: `"${created.title}" (Rev v1) is ready.`,
          variant: "success",
        });
        setQuickVoiceScriptId(created.id);
        return;
      }
      toast({
        title: nextStep === "submit" ? "Saved & submitted for review" : "AI draft saved to library",
        description: `Opened "${created.title}" (Rev v1).`,
        variant: "success",
      });
      navigate(`/scripts/${created.id}`);
    },
    onError: (err) => {
      toast({
        title: "Could not save draft",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const requiresApproval = stationQuery.data?.require_approval_before_audio ?? true;
  const canQuickVoice = isReviewer || !requiresApproval;

  const estSeconds = estimateReadingDurationSeconds(editableDraft, language);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            AI Script Assistant
          </h1>
          <p className="text-xs text-zinc-400">
            Generate structured Malayalam, Tamil & English radio drafts while keeping full editorial control.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {providerQuery.data?.is_mock_fallback && (
            <Badge variant="review" dot>
              Local Template Mode
            </Badge>
          )}
          <Button
            size="sm"
            leftIcon={
              genResult ? <SlidersHorizontal className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />
            }
            onClick={() => setBriefModalOpen(true)}
          >
            {genResult ? "Edit Brief & Regenerate" : "New AI Brief"}
          </Button>
        </div>
      </div>

      {/* Full-Width Draft Workspace */}
      {!genResult ? (
        <Card>
          <CardContent className="py-12">
            <EmptyState
              icon={<Sparkles className="h-5 w-5 text-orange-400" />}
              title="Ready to draft your next broadcast segment"
              description="Open the Broadcast Brief modal to pick Malayalam, Tamil, or English, tone, duration, and must-keep phrases. Generated text is always labeled as a draft for RJ review."
              action={
                <Button
                  size="sm"
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  onClick={() => setBriefModalOpen(true)}
                >
                  Create AI Brief
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Draft Output & Review</CardTitle>
              <CardDescription>
                Inspect, customize, and save to your Script Library before editorial approval.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="review">AI Draft</Badge>
              <Badge variant="brand">{language.toUpperCase()}</Badge>
              <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-1 font-mono text-xs text-orange-300">
                <Clock className="h-3 w-3" />
                {formatDuration(estSeconds)}
              </span>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <Alert
              variant={genResult.requires_factual_verification ? "warning" : "info"}
              title={
                genResult.requires_factual_verification
                  ? "Factual Verification Required"
                  : "Labeled as AI Draft"
              }
            >
              {genResult.requires_factual_verification
                ? "News, traffic, weather, and PSA scripts must be verified against trusted sources by a human reviewer before audio generation."
                : "Review and customize this draft to match your station voice before submitting for approval."}
            </Alert>

            {genResult.drafts.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {genResult.drafts.map((d, idx) => (
                  <Button
                    key={d.index}
                    size="sm"
                    variant={selectedIdx === idx ? "primary" : "secondary"}
                    onClick={() => {
                      setSelectedIdx(idx);
                      setEditableDraft(d.content);
                    }}
                  >
                    Variation {d.index} ({formatDuration(d.estimated_duration_seconds)})
                  </Button>
                ))}
              </div>
            )}

            <Input
              label="Script Title"
              value={editableTitle}
              onChange={(e) => setEditableTitle(e.target.value)}
            />

            <Textarea
              label="Editable Script Draft"
              rows={12}
              className="text-[15px] leading-relaxed"
              value={editableDraft}
              onChange={(e) => setEditableDraft(e.target.value)}
            />
          </CardContent>

          <CardFooter className="flex-wrap justify-between gap-2">
            <span className="text-[11px] text-zinc-500">
              AI-generated content stays labeled as a draft for RJ review.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                loading={saveDraftMutation.isPending && saveDraftMutation.variables === "draft"}
                disabled={!editableDraft.trim()}
                leftIcon={<Save className="h-3.5 w-3.5" />}
                onClick={() => saveDraftMutation.mutate("draft")}
              >
                Save Draft (v1)
              </Button>
              {canQuickVoice ? (
                <Button
                  loading={saveDraftMutation.isPending && saveDraftMutation.variables === "voice"}
                  disabled={!editableDraft.trim()}
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  onClick={() => saveDraftMutation.mutate("voice")}
                >
                  Save & Generate Voice
                </Button>
              ) : (
                <Button
                  loading={saveDraftMutation.isPending && saveDraftMutation.variables === "submit"}
                  disabled={!editableDraft.trim()}
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                  onClick={() => saveDraftMutation.mutate("submit")}
                >
                  Save & Submit for Review
                </Button>
              )}
            </div>
          </CardFooter>
        </Card>
      )}

      {/* Broadcast Brief Modal (No In-Page Form Clutter) */}
      <Modal
        open={briefModalOpen}
        onClose={() => setBriefModalOpen(false)}
        size="lg"
        title="New Broadcast Brief"
        description="Configure language, tone, target runtime, and talking points to generate AI draft variations."
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setBriefModalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={generateMutation.isPending}
              disabled={topic.trim().length < 3}
              leftIcon={<Sparkles className="h-3.5 w-3.5" />}
              onClick={() => generateMutation.mutate()}
            >
              Generate AI Draft
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Topic / Segment Subject"
            placeholder="e.g. Kochi Metro rain delay & evening chai vibes"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-3">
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
              label="Presentation Tone"
              value={tone}
              onChange={setTone}
              options={AI_TONE_OPTIONS}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Duration (sec)"
              type="number"
              min={10}
              max={600}
              value={targetDuration}
              onChange={(e) => setTargetDuration(e.target.value)}
            />
            <Input
              label="Variations"
              type="number"
              min={1}
              max={3}
              value={variations}
              onChange={(e) => setVariations(e.target.value)}
            />
            <Input
              label="Audience"
              placeholder="Commuters"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />
          </div>

          <Input
            label="Must-Preserve Brands / Names"
            placeholder="e.g. Kochi Metro, Lulu Mall, 98.3 FM"
            value={preservePhrases}
            onChange={(e) => setPreservePhrases(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Textarea
              label="Key Points to Cover"
              rows={3}
              placeholder="Bullet points or cues to include..."
              value={keyPoints}
              onChange={(e) => setKeyPoints(e.target.value)}
            />
            <Textarea
              label="Verified Reference Material (Optional)"
              rows={3}
              placeholder="Paste official press note, weather/traffic notice, or facts..."
              value={referenceMaterial}
              onChange={(e) => setReferenceMaterial(e.target.value)}
            />
          </div>
        </div>
      </Modal>
      <VoiceSynthesisModal
        open={Boolean(quickVoiceScriptId)}
        onClose={() => setQuickVoiceScriptId(null)}
        initialScriptId={quickVoiceScriptId ?? ""}
      />
    </div>
  );
}
