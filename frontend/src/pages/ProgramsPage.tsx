import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, Pencil, Plus, Search } from "lucide-react";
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
  ProgramOut,
  SupportedLanguage,
} from "@/lib/api";
import { getLanguageLabel } from "@/lib/scriptFormat";

export function ProgramsPage() {
  const { activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isStationAdmin = activeStation?.role === "station_admin";

  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProgramOut | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [scheduleInfo, setScheduleInfo] = useState("");
  const [description, setDescription] = useState("");
  const [defaultLanguage, setDefaultLanguage] = useState<SupportedLanguage>("ml");

  const programsQuery = useQuery({
    queryKey: ["programs", stationId],
    queryFn: () => apiFetch<ProgramOut[]>(`/stations/${stationId}/programs`),
    enabled: Boolean(stationId),
  });

  const openCreateModal = () => {
    setEditing(null);
    setName("");
    setSlug("");
    setScheduleInfo("");
    setDescription("");
    setDefaultLanguage(activeStation?.default_language ?? "ml");
    setModalOpen(true);
  };

  const openEditModal = (program: ProgramOut) => {
    setEditing(program);
    setName(program.name);
    setSlug(program.slug);
    setScheduleInfo(program.schedule_info ?? "");
    setDescription(program.description ?? "");
    setDefaultLanguage(program.default_language);
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!stationId) throw new Error("No active station");
      if (editing) {
        return apiFetch<ProgramOut>(`/stations/${stationId}/programs/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            schedule_info: scheduleInfo.trim() || null,
            description: description.trim() || null,
            default_language: defaultLanguage,
          }),
        });
      }
      return apiFetch<ProgramOut>(`/stations/${stationId}/programs`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          schedule_info: scheduleInfo.trim() || null,
          description: description.trim() || null,
          default_language: defaultLanguage,
        }),
      });
    },
    onSuccess: async (saved) => {
      toast({
        title: editing ? "Program updated" : "Program created",
        description: `${saved.name} is ready for script assignments.`,
        variant: "success",
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["programs", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Could not save program",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (program: ProgramOut) =>
      apiFetch<ProgramOut>(`/stations/${stationId}/programs/${program.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !program.is_active }),
      }),
    onSuccess: async (updated) => {
      toast({
        title: updated.is_active ? "Program activated" : "Program paused",
        description: updated.name,
        variant: "info",
      });
      await queryClient.invalidateQueries({ queryKey: ["programs", stationId] });
    },
  });

  const filtered = (programsQuery.data ?? []).filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${p.slug} ${p.schedule_info ?? ""}`.toLowerCase().includes(q);
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Programs & Shows
          </h1>
          <p className="text-xs text-zinc-400">
            Organize station shows, broadcast slots, and default script languages.
          </p>
        </div>
        {isStationAdmin && (
          <Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={openCreateModal}>
            New Program
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Layers className="h-4 w-4 text-orange-400" />
            <div>
              <CardTitle>Station Show Lineup</CardTitle>
              <CardDescription>
                {activeStation ? activeStation.station_name : "No station selected"}
              </CardDescription>
            </div>
          </div>
          <div className="w-full sm:w-64">
            <Input
              placeholder="Search programs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftAddon={<Search className="h-3.5 w-3.5" />}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {programsQuery.isError ? (
            <div className="p-5">
              <Alert variant="error" title="Unable to load programs">
                {(programsQuery.error as Error).message}
              </Alert>
            </div>
          ) : (
            <DataTable
              className="rounded-none border-0"
              data={filtered}
              loading={programsQuery.isLoading}
              rowKey={(p) => p.id}
              emptyTitle="No programs found"
              emptyDescription={
                isStationAdmin
                  ? "Create your first radio show to organize scripts and voice defaults."
                  : "No programs have been created for this station yet."
              }
              emptyAction={
                isStationAdmin ? (
                  <Button size="sm" onClick={openCreateModal}>
                    Create First Program
                  </Button>
                ) : undefined
              }
              columns={[
                {
                  key: "name",
                  header: "Program",
                  sortable: true,
                  sortValue: (p) => p.name,
                  render: (p) => (
                    <div>
                      <p className="font-medium text-zinc-100">{p.name}</p>
                      <p className="text-xs text-zinc-400">
                        {p.description || <span className="font-mono text-zinc-500">{p.slug}</span>}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "schedule",
                  header: "Schedule",
                  render: (p) => (
                    <span className="text-xs text-zinc-300">{p.schedule_info || "—"}</span>
                  ),
                },
                {
                  key: "language",
                  header: "Language",
                  sortable: true,
                  sortValue: (p) => p.default_language,
                  render: (p) => (
                    <Badge variant="brand">
                      {getLanguageLabel(p.default_language)}
                    </Badge>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  sortable: true,
                  sortValue: (p) => (p.is_active ? "active" : "inactive"),
                  render: (p) => (
                    <Badge variant={p.is_active ? "approved" : "neutral"} dot>
                      {p.is_active ? "Active" : "Paused"}
                    </Badge>
                  ),
                },
                ...(isStationAdmin
                  ? [
                      {
                        key: "actions",
                        header: "Actions",
                        align: "right" as const,
                        render: (p: ProgramOut) => (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              leftIcon={<Pencil className="h-3 w-3" />}
                              onClick={() => openEditModal(p)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => toggleActiveMutation.mutate(p)}
                            >
                              {p.is_active ? "Pause" : "Activate"}
                            </Button>
                          </div>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </CardContent>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "New Radio Program"}
        description="Shows group related Malayalam and English scripts."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={saveMutation.isPending}
              disabled={!name.trim() || (!editing && !slug.trim())}
              onClick={() => saveMutation.mutate()}
            >
              {editing ? "Save Changes" : "Create Program"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Program Name"
            placeholder="Kochi Morning Drive"
            value={name}
            onChange={(e) => {
              const val = e.target.value;
              setName(val);
              if (!editing) {
                setSlug(
                  val
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, "")
                );
              }
            }}
          />
          {!editing && (
            <Input
              label="Program Slug"
              placeholder="kochi-morning-drive"
              hint="Lowercase letters, numbers, and hyphens."
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          )}
          <Input
            label="Broadcast Schedule"
            placeholder="Mon–Sat · 7:00 AM – 10:00 AM"
            value={scheduleInfo}
            onChange={(e) => setScheduleInfo(e.target.value)}
          />
          <Dropdown
            label="Default Language"
            value={defaultLanguage}
            onChange={(val) => setDefaultLanguage(val as SupportedLanguage)}
            options={LANGUAGE_OPTIONS.map((l) => ({
              value: l.value,
              label: l.label,
              badge: l.badge,
            }))}
          />
          <Textarea
            label="Description"
            rows={3}
            placeholder="Show format, target listeners, and tone notes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
