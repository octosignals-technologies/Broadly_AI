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
  GenerationMode,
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
  const [batchVoiceScriptIds, setBatchVoiceScriptIds] = useState<string[]>([]);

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
  const [generationMode, setGenerationMode] = useState<GenerationMode>("variations");

  // Generated draft state
  const [genResult, setGenResult] = useState<AIScriptGenerateResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editableTitle, setEditableTitle] = useState("");
  const [editableDraft, setEditableDraft] = useState("");
  const [editableParts, setEditableParts] = useState<Array<{ title: string; content: string }>>([]);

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
      const count = Math.min(5, Math.max(1, Number(variations) || 1));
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
          variations: count,
          generation_mode: count > 1 ? generationMode : "variations",
        }),
      });
    },
    onSuccess: (res) => {
      const baseTitle = topic.trim().slice(0, 120);
      setGenResult(res);
      setSelectedIdx(0);
      setEditableDraft(res.drafts[0]?.content ?? "");
      setEditableTitle(baseTitle);
      if (res.generation_mode === "continuous" && res.drafts.length > 1) {
        setEditableParts(
          res.drafts.map((d, idx) => ({
            title: `${baseTitle} — Part ${idx + 1}/${res.drafts.length}`,
            content: d.content,
          }))
        );
      } else {
        setEditableParts([]);
      }
      setBriefModalOpen(false);
      toast({
        title:
          res.generation_mode === "continuous" && res.drafts.length > 1
            ? `Generated ${res.drafts.length} continuous parts`
            : `Generated ${res.drafts.length} AI draft${res.drafts.length > 1 ? "s" : ""}`,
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

  const isContinuousSeries =
    genResult?.generation_mode === "continuous" && editableParts.length > 1;

  const saveDraftMutation = useMutation({
    mutationFn: async (nextStep: "draft" | "submit" | "voice") => {
      if (!stationId || !genResult) throw new Error("No draft to save");
      const dur = Math.min(600, Math.max(10, Number(targetDuration) || 30));
      const itemsToSave = isContinuousSeries
        ? editableParts.map((p, idx) => ({
            title: p.title.trim() || `${topic.trim()} — Part ${idx + 1}/${editableParts.length}`,
            content: normalizeScriptText(p.content),
          }))
        : [
            {
              title: editableTitle.trim() || topic.trim(),
              content: normalizeScriptText(editableDraft),
            },
          ];

      const savedList: ScriptDetailOut[] = [];
      for (const item of itemsToSave) {
        let created = await apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts`, {
          method: "POST",
          body: JSON.stringify({
            title: item.title,
            language,
            content_type: contentType,
            topic: topic.trim(),
            target_duration_seconds: dur,
            content: item.content,
            source_type: "ai_draft",
            ai_model_used: genResult.is_mock_fallback ? "local_template" : "ai_assistant",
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
            description: `Choose one voice to generate ${createdList.length} separate audio clips.`,
            variant: "success",
          });
          setBatchVoiceScriptIds(createdList.map((s) => s.id));
        } else if (createdList[0]) {
          toast({
            title: "Saved! Choose a voice to generate audio",
            description: `"${createdList[0].title}" (Rev v1) is ready.`,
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
              ? `Saved & submitted ${createdList.length} continuous scripts`
              : `Saved ${createdList.length} continuous scripts`,
          description: "All parts added to your Script Library in sequence.",
          variant: "success",
        });
        navigate("/scripts");
        return;
      }
      const single = createdList[0];
      toast({
        title: nextStep === "submit" ? "Saved & submitted for review" : "AI draft saved to library",
        description: `Opened "${single.title}" (Rev v1).`,
        variant: "success",
      });
      navigate(`/scripts/${single.id}`);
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
            {genResult ? "Edit & Regenerate" : "New AI Script"}
          </Button>
        </div>
      </div>

      {/* Full-Width Draft Workspace */}
      {!genResult ? (
        <Card>
          <CardContent className="py-12">
            <EmptyState
              icon={<Sparkles className="h-5 w-5 text-orange-400" />}
              title="Ready to write your next radio script"
              description="Choose language, style, target length, and key points to create script drafts you can edit before recording."
              action={
                <Button
                  size="sm"
                  leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  onClick={() => setBriefModalOpen(true)}
                >
                  Write Script with AI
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

            {isContinuousSeries ? (
              <div className="space-y-4">
                {editableParts.map((part, idx) => {
                  const partSec = estimateReadingDurationSeconds(part.content, language);
                  return (
                    <div
                      key={idx}
                      className="space-y-3 rounded-xl border border-white/[0.08] bg-[#16181D] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="brand">
                            Part {idx + 1} of {editableParts.length}
                          </Badge>
                          <span className="text-xs text-zinc-400">
                            {idx === 0
                              ? "Opening & Hook"
                              : idx === editableParts.length - 1
                                ? "Final Continuation & Wrap-Up"
                                : "Middle Continuation"}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-0.5 font-mono text-[11px] text-orange-300">
                          <Clock className="h-3 w-3" />
                          {formatDuration(partSec)}
                        </span>
                      </div>

                      <Input
                        label={`Part ${idx + 1} Script Title`}
                        value={part.title}
                        onChange={(e) => {
                          const next = [...editableParts];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setEditableParts(next);
                        }}
                      />
                      <Textarea
                        label={`Part ${idx + 1} Text`}
                        rows={5}
                        className="text-[14px] leading-relaxed"
                        value={part.content}
                        onChange={(e) => {
                          const next = [...editableParts];
                          next[idx] = { ...next[idx], content: e.target.value };
                          setEditableParts(next);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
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
              </>
            )}
          </CardContent>

          <CardFooter className="flex-wrap justify-between gap-2">
            <span className="text-[11px] text-zinc-500">
              {isContinuousSeries
                ? `Saves ${editableParts.length} separate scripts so you can generate ${editableParts.length} continuous audio clips.`
                : "AI-generated content stays labeled as a draft for RJ review."}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                loading={saveDraftMutation.isPending && saveDraftMutation.variables === "draft"}
                disabled={
                  isContinuousSeries
                    ? editableParts.some((p) => !p.content.trim())
                    : !editableDraft.trim()
                }
                leftIcon={<Save className="h-3.5 w-3.5" />}
                onClick={() => saveDraftMutation.mutate("draft")}
              >
                {isContinuousSeries
                  ? `Save All ${editableParts.length} Scripts`
                  : "Save as Draft"}
              </Button>
              {canQuickVoice ? (
                <Button
                  loading={saveDraftMutation.isPending && saveDraftMutation.variables === "voice"}
                  disabled={
                    isContinuousSeries
                      ? editableParts.some((p) => !p.content.trim())
                      : !editableDraft.trim()
                  }
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  onClick={() => saveDraftMutation.mutate("voice")}
                >
                  {isContinuousSeries
                    ? `Save & Create ${editableParts.length} Audios`
                    : "Save & Generate Voice"}
                </Button>
              ) : (
                <Button
                  loading={saveDraftMutation.isPending && saveDraftMutation.variables === "submit"}
                  disabled={
                    isContinuousSeries
                      ? editableParts.some((p) => !p.content.trim())
                      : !editableDraft.trim()
                  }
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                  onClick={() => saveDraftMutation.mutate("submit")}
                >
                  {isContinuousSeries
                    ? `Save & Submit All ${editableParts.length}`
                    : "Save & Submit for Review"}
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
        title="Write Script with AI"
        description="Choose language, speaking style, target length, and key points to generate script options."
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
              Generate Draft
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <Input
            label="Topic / Subject"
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
              label="Show Type"
              searchable
              value={contentType}
              onChange={(val) => setContentType(val as ScriptContentType)}
              options={SCRIPT_CONTENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
            <Dropdown
              label="Speaking Style"
              value={tone}
              onChange={setTone}
              options={AI_TONE_OPTIONS}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Output Mode"
              value={generationMode}
              onChange={(v) => {
                const mode = v as GenerationMode;
                setGenerationMode(mode);
                if (mode === "continuous" && Number(variations) < 2) {
                  setVariations("3");
                }
              }}
              options={[
                {
                  value: "variations",
                  label: "Alternative Drafts",
                  description: "Independent options for 1 single script",
                },
                {
                  value: "continuous",
                  label: "Continuous Series (Multi-Part)",
                  description: "Linked Part 1 → Part 2 → Part 3 scripts & audios",
                },
              ]}
            />
            <Input
              label={
                generationMode === "continuous"
                  ? "Number of Continuous Parts (1–5)"
                  : "Draft Options (1–5)"
              }
              type="number"
              min={1}
              max={5}
              value={variations}
              onChange={(e) => setVariations(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={
                generationMode === "continuous"
                  ? "Target Length per Part (sec)"
                  : "Target Length (sec)"
              }
              type="number"
              min={10}
              max={600}
              value={targetDuration}
              onChange={(e) => setTargetDuration(e.target.value)}
            />
            <Input
              label="Listeners / Audience"
              placeholder="Commuters"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />
          </div>

          <Input
            label="Names / Brands to Keep Exact"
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
              label="Source Notes / Facts (Optional)"
              rows={3}
              placeholder="Paste official press note, weather/traffic notice, or facts..."
              value={referenceMaterial}
              onChange={(e) => setReferenceMaterial(e.target.value)}
            />
          </div>
        </div>
      </Modal>
      <VoiceSynthesisModal
        open={Boolean(quickVoiceScriptId) || batchVoiceScriptIds.length > 0}
        onClose={() => {
          setQuickVoiceScriptId(null);
          setBatchVoiceScriptIds([]);
        }}
        initialScriptId={quickVoiceScriptId ?? ""}
        initialScriptIds={batchVoiceScriptIds.length > 0 ? batchVoiceScriptIds : undefined}
      />
    </div>
  );
}
