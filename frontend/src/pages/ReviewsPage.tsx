import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckSquare, ExternalLink, MessageSquareWarning, Mic, XCircle } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Modal,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";
import { VoiceSynthesisModal } from "@/components/voice/VoiceSynthesisModal";
import { useAuth } from "@/contexts/AuthContext";
import {
  apiFetch,
  ApiError,
  ReviewQueueItemOut,
  ScriptDetailOut,
} from "@/lib/api";
import { formatDuration, getScriptStatusMeta } from "@/lib/scriptFormat";

export function ReviewsPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [quickVoiceScriptId, setQuickVoiceScriptId] = useState<string | null>(null);
  const [approveAndVoicePending, setApproveAndVoicePending] = useState(false);

  const queueQuery = useQuery({
    queryKey: ["review-queue", stationId],
    queryFn: () => apiFetch<ReviewQueueItemOut[]>(`/stations/${stationId}/reviews/queue`),
    enabled: Boolean(stationId),
  });

  const detailQuery = useQuery({
    queryKey: ["script", stationId, selectedId],
    queryFn: () => apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedId}`),
    enabled: Boolean(stationId && selectedId),
  });

  const decisionMutation = useMutation({
    mutationFn: (decision: "approve" | "request_changes" | "reject") => {
      if (!stationId || !selectedId) throw new Error("Missing context");
      return apiFetch<ScriptDetailOut>(`/stations/${stationId}/scripts/${selectedId}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          comment: comment.trim() || null,
        }),
      });
    },
    onSuccess: async (updated, decision) => {
      const openVoice = approveAndVoicePending && decision === "approve";
      setApproveAndVoicePending(false);
      const label =
        decision === "approve"
          ? openVoice
            ? "Approved! Pick a voice"
            : "Script approved"
          : decision === "request_changes"
            ? "Changes requested"
            : "Script rejected";
      toast({
        title: label,
        description: `${updated.title} (v${updated.current_revision_number})`,
        variant: decision === "approve" ? "success" : "info",
      });
      setSelectedId(null);
      setComment("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["review-queue", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["scripts", stationId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
      ]);
      if (openVoice) {
        setQuickVoiceScriptId(updated.id);
      }
    },
    onError: (err) => {
      setApproveAndVoicePending(false);
      toast({
        title: "Review action failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
          Script Review Queue
        </h1>
        <p className="text-xs text-zinc-400">
          Inspect submitted Malayalam, Tamil & English scripts before audio generation.
        </p>
      </div>

      <Card>
        <CardHeader className="flex items-center gap-2.5">
          <CheckSquare className="h-4 w-4 text-orange-400" />
          <div>
            <CardTitle>Awaiting Editorial Approval</CardTitle>
            <CardDescription>
              {activeStation ? activeStation.station_name : "Select a station"}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {queueQuery.isError ? (
            <div className="p-5">
              <Alert variant="error" title="Could not load review queue">
                {(queueQuery.error as Error).message}
              </Alert>
            </div>
          ) : (
            <DataTable
              className="rounded-none border-0"
              data={queueQuery.data ?? []}
              loading={queueQuery.isLoading}
              rowKey={(item) => item.id}
              onRowClick={(item) => {
                setComment("");
                setSelectedId(item.id);
              }}
              emptyTitle="Review queue is clear"
              emptyDescription="No scripts are currently waiting for approval in this station."
              columns={[
                {
                  key: "title",
                  header: "Script",
                  sortable: true,
                  sortValue: (i) => i.title,
                  render: (i) => (
                    <div>
                      <p className="malayalam-text font-medium text-zinc-100">{i.title}</p>
                      <p className="text-xs text-zinc-400">
                        Author: {i.author_name || "Station Member"} · Rev v{i.current_revision_number}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "language",
                  header: "Lang",
                  render: (i) => <Badge variant="brand">{i.language.toUpperCase()}</Badge>,
                },
                {
                  key: "duration",
                  header: "Duration",
                  render: (i) => (
                    <span className="font-mono text-xs tabular-nums text-zinc-300">
                      {formatDuration(i.estimated_duration_seconds)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (i) => {
                    const meta = getScriptStatusMeta(i.status);
                    return (
                      <Badge variant={meta.variant} dot>
                        {meta.label}
                      </Badge>
                    );
                  },
                },
                {
                  key: "actions",
                  header: "Action",
                  align: "right",
                  render: (i) => (
                    <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setComment("");
                          setSelectedId(i.id);
                        }}
                      >
                        Inspect
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Open script editor"
                        aria-label="Open script editor"
                        leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        onClick={() => navigate(`/scripts/${i.id}`)}
                      />
                    </div>
                  ),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {/* Quick Review Modal */}
      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size="lg"
        title={detailQuery.data ? `Review: ${detailQuery.data.title}` : "Loading script..."}
        description={
          detailQuery.data
            ? `Revision v${detailQuery.data.current_revision_number} · Est. ${formatDuration(detailQuery.data.estimated_duration_seconds)}`
            : undefined
        }
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => setSelectedId(null)}>
              Close
            </Button>
            {detailQuery.data && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<XCircle className="h-3.5 w-3.5" />}
                  loading={decisionMutation.isPending && decisionMutation.variables === "reject"}
                  onClick={() => decisionMutation.mutate("reject")}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<MessageSquareWarning className="h-3.5 w-3.5" />}
                  loading={decisionMutation.isPending && decisionMutation.variables === "request_changes"}
                  onClick={() => decisionMutation.mutate("request_changes")}
                >
                  Request Changes
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Check className="h-3.5 w-3.5" />}
                  loading={
                    decisionMutation.isPending &&
                    decisionMutation.variables === "approve" &&
                    !approveAndVoicePending
                  }
                  onClick={() => {
                    setApproveAndVoicePending(false);
                    decisionMutation.mutate("approve");
                  }}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  leftIcon={<Mic className="h-3.5 w-3.5" />}
                  loading={
                    decisionMutation.isPending &&
                    decisionMutation.variables === "approve" &&
                    approveAndVoicePending
                  }
                  onClick={() => {
                    setApproveAndVoicePending(true);
                    decisionMutation.mutate("approve");
                  }}
                >
                  Approve & Voice
                </Button>
              </div>
            )}
          </div>
        }
      >
        {detailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : detailQuery.data ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-white/[0.08] bg-[#16181D] p-4">
              <p className="malayalam-text whitespace-pre-wrap text-sm text-zinc-100">
                {detailQuery.data.current_content}
              </p>
            </div>
            <Textarea
              label="Reviewer Feedback (required for Request Changes / Reject)"
              rows={3}
              placeholder="Add pronunciation notes, factual checks, or phrasing feedback for the RJ..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
        ) : null}
      </Modal>

      <VoiceSynthesisModal
        open={Boolean(quickVoiceScriptId)}
        onClose={() => setQuickVoiceScriptId(null)}
        initialScriptId={quickVoiceScriptId ?? ""}
      />
    </div>
  );
}
