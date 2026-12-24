import { useMemo, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Play, Plus, RefreshCw, Search, Settings, ShieldAlert, Square, UserPlus } from "lucide-react";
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
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import {
  AdminUserOut,
  AdminVoicePresetOut,
  apiFetch,
  ApiError,
  LANGUAGE_OPTIONS,
  ProviderConfigOut,
  StationOut,
  SupportedLanguage,
} from "@/lib/api";
import { getLanguageLabel, getTtsProviderLabel } from "@/lib/scriptFormat";
import { useVoiceSamplePlayer } from "@/lib/useVoiceSamplePlayer";

type ConfigSection = "providers" | "voices" | "users" | "stations";

const SECTION_META: Record<ConfigSection, { title: string; subtitle: string }> = {
  providers: {
    title: "API Keys & Providers",
    subtitle: "Configure encrypted server-side LLM & TTS credentials, models, and defaults.",
  },
  voices: {
    title: "Voice Catalog",
    subtitle: "Add custom provider voice IDs or toggle available Malayalam, Tamil & English voices.",
  },
  users: {
    title: "Users & Station Admins",
    subtitle: "Create Station Admins, Reviewers, and RJs across any radio station.",
  },
  stations: {
    title: "Stations",
    subtitle: "Create and manage isolated radio station tenants.",
  },
};

export function ConfigurationsPage() {
  const { user, refreshMe } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { section } = useParams<{ section?: string }>();

  const activeSection: ConfigSection | null =
    section === "providers" ||
    section === "voices" ||
    section === "users" ||
    section === "stations"
      ? section
      : null;

  const [voiceSearch, setVoiceSearch] = useState("");
  const [voiceProviderFilter, setVoiceProviderFilter] = useState("");
  const [voiceLangFilter, setVoiceLangFilter] = useState("");
  const [userSearch, setUserSearch] = useState("");

  const {
    loadingKey: sampleLoadingKey,
    playingKey: samplePlayingKey,
    toggleSample,
  } = useVoiceSamplePlayer();

  // Provider edit modal
  const [editProvider, setEditProvider] = useState<ProviderConfigOut | null>(null);
  const [modelName, setModelName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [isEnabled, setIsEnabled] = useState(false);
  const [isDefault, setIsDefault] = useState(false);

  // Create user modal
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newLang, setNewLang] = useState<SupportedLanguage>("ml");
  const [newStationId, setNewStationId] = useState("");
  const [newRole, setNewRole] = useState<"station_admin" | "reviewer" | "rj">("station_admin");
  const [newIsPlatformAdmin, setNewIsPlatformAdmin] = useState(false);

  // Assign user to station modal
  const [assignUser, setAssignUser] = useState<AdminUserOut | null>(null);
  const [assignStationId, setAssignStationId] = useState("");
  const [assignRole, setAssignRole] = useState<"station_admin" | "reviewer" | "rj">("rj");

  // Toggle user active confirm
  const [toggleUserTarget, setToggleUserTarget] = useState<AdminUserOut | null>(null);

  // Create station modal
  const [createStationOpen, setCreateStationOpen] = useState(false);
  const [stationName, setStationName] = useState("");
  const [stationSlug, setStationSlug] = useState("");
  const [stationLang, setStationLang] = useState<SupportedLanguage>("ml");

  // Create / edit voice preset modal & disable confirm
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [editingVoice, setEditingVoice] = useState<AdminVoicePresetOut | null>(null);
  const [voiceProviderKey, setVoiceProviderKey] = useState("sarvam");
  const [voiceCode, setVoiceCode] = useState("");
  const [voiceDisplayName, setVoiceDisplayName] = useState("");
  const [voiceLang, setVoiceLang] = useState<SupportedLanguage>("ml");
  const [voiceGender, setVoiceGender] = useState("Female");
  const [voiceDesc, setVoiceDesc] = useState("");
  const [toggleVoiceTarget, setToggleVoiceTarget] = useState<AdminVoicePresetOut | null>(null);

  if (!user?.is_platform_admin) {
    return <Navigate to="/dashboard" replace />;
  }

  if (!activeSection) {
    return <Navigate to="/configurations/providers" replace />;
  }

  const providersQuery = useQuery({
    queryKey: ["admin-providers"],
    queryFn: () => apiFetch<ProviderConfigOut[]>("/admin/providers"),
    enabled: activeSection === "providers",
  });

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => apiFetch<AdminUserOut[]>("/admin/users"),
    enabled: activeSection === "users",
  });

  const stationsQuery = useQuery({
    queryKey: ["stations"],
    queryFn: () => apiFetch<StationOut[]>("/stations"),
  });

  const voicesAdminQuery = useQuery({
    queryKey: ["admin-voices"],
    queryFn: () => apiFetch<AdminVoicePresetOut[]>("/admin/voices"),
    enabled: activeSection === "voices",
  });

  const voiceProviderOptions = useMemo(() => {
    const keys = Array.from(new Set((voicesAdminQuery.data ?? []).map((v) => v.provider_key)));
    return keys.sort().map((key) => ({
      value: key,
      label: getTtsProviderLabel(key),
    }));
  }, [voicesAdminQuery.data]);

    const filteredVoices = useMemo(() => {
    const q = voiceSearch.trim().toLowerCase();
    return (voicesAdminQuery.data ?? []).filter((v) => {
      if (voiceProviderFilter && v.provider_key !== voiceProviderFilter) return false;
      if (voiceLangFilter) {
        const extraLangs = Array.isArray((v.capabilities as Record<string, unknown>)?.languages)
          ? ((v.capabilities as Record<string, unknown>).languages as string[])
          : [];
        const matchesLang =
          v.language === voiceLangFilter ||
          extraLangs.includes(voiceLangFilter) ||
          v.provider_key === "elevenlabs";
        if (!matchesLang) return false;
      }
      if (!q) return true;
      return `${v.display_name} ${v.provider_key} ${v.voice_code}`.toLowerCase().includes(q);
    });
  }, [voicesAdminQuery.data, voiceSearch, voiceProviderFilter, voiceLangFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return (usersQuery.data ?? []).filter((u) => {
      if (!q) return true;
      const stationNames = u.memberships.map((m) => `${m.station_name} ${m.role}`).join(" ");
      return `${u.full_name} ${u.email} ${stationNames}`.toLowerCase().includes(q);
    });
  }, [usersQuery.data, userSearch]);

  const openVoiceModal = (preset: AdminVoicePresetOut | null) => {
    setEditingVoice(preset);
    if (preset) {
      setVoiceProviderKey(preset.provider_key);
      setVoiceCode(preset.voice_code);
      setVoiceDisplayName(preset.display_name);
      setVoiceLang(preset.language);
      setVoiceGender(preset.gender ?? "");
      setVoiceDesc(preset.description ?? "");
    } else {
      setVoiceProviderKey("lares");
      setVoiceCode("");
      setVoiceDisplayName("");
      setVoiceLang("ml");
      setVoiceGender("Female");
      setVoiceDesc("");
    }
    setVoiceModalOpen(true);
  };

  const saveVoiceMutation = useMutation({
    mutationFn: () => {
      const payload = {
        provider_key: voiceProviderKey,
        voice_code: voiceCode.trim(),
        display_name: voiceDisplayName.trim(),
        language: voiceLang,
        gender: voiceGender.trim() || null,
        description: voiceDesc.trim() || null,
        supports_speed: true,
        supports_pitch: voiceProviderKey !== "elevenlabs",
      };
      if (editingVoice) {
        return apiFetch<AdminVoicePresetOut>(`/admin/voices/${editingVoice.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<AdminVoicePresetOut>("/admin/voices", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (saved) => {
      toast({
        title: editingVoice ? "Voice preset updated" : "Voice preset added",
        description: saved.display_name,
        variant: "success",
      });
      setVoiceModalOpen(false);
      setEditingVoice(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-voices"] }),
        queryClient.invalidateQueries({ queryKey: ["voice-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets"] }),
        queryClient.invalidateQueries({ queryKey: ["scripts"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics"] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics"] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: editingVoice ? "Failed to update voice" : "Failed to add voice",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const toggleVoiceMutation = useMutation({
    mutationFn: (v: AdminVoicePresetOut) =>
      apiFetch<AdminVoicePresetOut>(`/admin/voices/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !v.is_active }),
      }),
    onSuccess: async (updated) => {
      toast({
        title: updated.is_active ? "Voice preset enabled" : "Voice preset disabled",
        description: updated.display_name,
        variant: updated.is_active ? "success" : "info",
      });
      setToggleVoiceTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-voices"] }),
        queryClient.invalidateQueries({ queryKey: ["voice-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["audio-assets"] }),
        queryClient.invalidateQueries({ queryKey: ["scripts"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-analytics"] }),
        queryClient.invalidateQueries({ queryKey: ["station-analytics"] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Action failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const saveProviderMutation = useMutation({
    mutationFn: (opts: { clearKey?: boolean }) => {
      if (!editProvider) throw new Error("No provider selected");
      return apiFetch<ProviderConfigOut>(`/admin/providers/${editProvider.provider_key}`, {
        method: "PUT",
        body: JSON.stringify({
          model_name: modelName.trim(),
          base_url: baseUrl.trim() || null,
          api_key: opts.clearKey ? null : apiKeyInput.trim() || null,
          clear_api_key: Boolean(opts.clearKey),
          is_enabled: opts.clearKey ? false : isEnabled,
          is_default: opts.clearKey ? false : isDefault,
        }),
      });
    },
    onSuccess: async (updated) => {
      toast({
        title: `${updated.display_name} updated`,
        description: updated.is_enabled ? "Provider enabled." : "Configuration saved.",
        variant: "success",
      });
      setEditProvider(null);
      setApiKeyInput("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-providers"] }),
        queryClient.invalidateQueries({ queryKey: ["ai-provider"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-voices"] }),
        queryClient.invalidateQueries({ queryKey: ["voice-catalog"] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Failed to save provider config",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const syncElevenLabsMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ added: number }>("/admin/providers/elevenlabs/sync-voices", {
        method: "POST",
      }),
    onSuccess: async (res) => {
      toast({
        title: "ElevenLabs voices synced",
        description:
          res.added > 0
            ? `Added ${res.added} new voice${res.added > 1 ? "s" : ""} to Voice Catalog.`
            : "All ElevenLabs account voices are already in Voice Catalog.",
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-voices"] }),
        queryClient.invalidateQueries({ queryKey: ["voice-catalog"] }),
      ]);
    },
    onError: (err) => {
      toast({
        title: "Sync failed",
        description: err instanceof ApiError ? err.message : "Could not sync ElevenLabs voices",
        variant: "error",
      });
    },
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      apiFetch<AdminUserOut>("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: newEmail.trim(),
          full_name: newFullName.trim(),
          password: newPassword,
          preferred_language: newLang,
          is_platform_admin: newIsPlatformAdmin,
          station_id: newStationId || null,
          role: newRole,
        }),
      }),
    onSuccess: async (created) => {
      toast({
        title: "User created",
        description: `${created.full_name} (${created.email})`,
        variant: "success",
      });
      setCreateUserOpen(false);
      setNewEmail("");
      setNewFullName("");
      setNewPassword("");
      setNewStationId("");
      setNewIsPlatformAdmin(false);
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err) => {
      toast({
        title: "Could not create user",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const assignStationMutation = useMutation({
    mutationFn: () => {
      if (!assignUser) throw new Error("No user");
      return apiFetch<AdminUserOut>(`/admin/users/${assignUser.id}/stations`, {
        method: "POST",
        body: JSON.stringify({ station_id: assignStationId, role: assignRole }),
      });
    },
    onSuccess: async () => {
      toast({ title: "Station assignment updated", variant: "success" });
      setAssignUser(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await refreshMe();
    },
    onError: (err) => {
      toast({
        title: "Assignment failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const toggleUserActiveMutation = useMutation({
    mutationFn: (target: AdminUserOut) =>
      apiFetch<AdminUserOut>(`/admin/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !target.is_active }),
      }),
    onSuccess: async (updated) => {
      toast({
        title: updated.is_active ? "User reactivated" : "User deactivated",
        description: updated.is_active
          ? updated.email
          : "All active sessions were immediately revoked.",
        variant: "info",
      });
      setToggleUserTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (err) => {
      toast({
        title: "Action failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const createStationMutation = useMutation({
    mutationFn: () =>
      apiFetch<StationOut>("/stations", {
        method: "POST",
        body: JSON.stringify({
          name: stationName.trim(),
          slug: stationSlug.trim().toLowerCase(),
          default_language: stationLang,
          require_approval_before_audio: true,
          allow_self_approval: false,
        }),
      }),
    onSuccess: async (created) => {
      toast({ title: "Station created", description: created.name, variant: "success" });
      setCreateStationOpen(false);
      setStationName("");
      setStationSlug("");
      await queryClient.invalidateQueries({ queryKey: ["stations"] });
      await refreshMe();
    },
    onError: (err) => {
      toast({
        title: "Could not create station",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const meta = SECTION_META[activeSection];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Configurations
          </p>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">{meta.title}</h1>
          <p className="text-xs text-zinc-400">{meta.subtitle}</p>
        </div>

        {activeSection === "voices" && (
          <Button
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => openVoiceModal(null)}
          >
            Add Voice Preset
          </Button>
        )}
        {activeSection === "users" && (
          <Button
            size="sm"
            leftIcon={<UserPlus className="h-3.5 w-3.5" />}
            onClick={() => setCreateUserOpen(true)}
          >
            Create User / Admin
          </Button>
        )}
        {activeSection === "stations" && (
          <Button
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setCreateStationOpen(true)}
          >
            New Station
          </Button>
        )}
      </div>

      {/* Submenu: API Keys & Providers */}
      {activeSection === "providers" && (
        <Card>
          <CardHeader className="flex items-center gap-2.5">
            <Settings className="h-4 w-4 text-orange-400" />
            <div>
              <CardTitle>AI & TTS Provider Keys</CardTitle>
              <CardDescription>
                Keys are encrypted at rest on the server and never exposed back to the browser.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <DataTable
              className="rounded-none border-0"
              data={providersQuery.data ?? []}
              loading={providersQuery.isLoading}
              rowKey={(p) => p.id}
              defaultPageSize={10}
              itemLabel="providers"
              columns={[
                {
                  key: "name",
                  header: "Provider",
                  sortable: true,
                  sortValue: (p) => p.display_name,
                  render: (p) => (
                    <div>
                      <p className="font-medium text-zinc-100">{p.display_name}</p>
                      <p className="font-mono text-[11px] text-zinc-500">{p.provider_key}</p>
                    </div>
                  ),
                },
                {
                  key: "category",
                  header: "Type",
                  sortable: true,
                  sortValue: (p) => p.category,
                  render: (p) => (
                    <Badge variant={p.category === "llm" ? "brand" : "generated"}>
                      {p.category.toUpperCase()}
                    </Badge>
                  ),
                },
                {
                  key: "model",
                  header: "Model",
                  render: (p) => <span className="font-mono text-xs text-zinc-300">{p.model_name}</span>,
                },
                {
                  key: "key",
                  header: "API Key",
                  render: (p) =>
                    p.has_api_key ? (
                      <span className="font-mono text-xs text-emerald-300">{p.masked_api_key}</span>
                    ) : (
                      <span className="text-xs text-zinc-500">Not configured</span>
                    ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (p) => (
                    <div className="flex items-center gap-1.5">
                      <Badge variant={p.is_enabled ? "approved" : "neutral"} dot>
                        {p.is_enabled ? "Enabled" : "Disabled"}
                      </Badge>
                      {p.is_default && <Badge variant="brand">Default</Badge>}
                    </div>
                  ),
                },
                {
                  key: "action",
                  header: "Action",
                  align: "right",
                  render: (p) => (
                    <div className="inline-flex items-center gap-1.5">
                      {p.provider_key === "elevenlabs" && p.has_api_key && (
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<RefreshCw className="h-3 w-3" />}
                          loading={syncElevenLabsMutation.isPending}
                          onClick={() => syncElevenLabsMutation.mutate()}
                        >
                          Sync Voices
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditProvider(p);
                          setModelName(p.model_name);
                          setBaseUrl(p.base_url ?? "");
                          setApiKeyInput("");
                          setIsEnabled(p.is_enabled);
                          setIsDefault(p.is_default);
                        }}
                      >
                        Configure
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {/* Submenu: Voice Catalog */}
      {activeSection === "voices" && (
        <div className="space-y-3">
          <Card>
            <CardContent className="grid gap-3 p-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <Input
                  placeholder="Search voice name, provider, or voice ID..."
                  value={voiceSearch}
                  onChange={(e) => setVoiceSearch(e.target.value)}
                  leftAddon={<Search className="h-3.5 w-3.5" />}
                />
              </div>
              <div className="sm:col-span-3">
                <Dropdown
                  clearable
                  placeholder="All providers"
                  value={voiceProviderFilter}
                  onChange={setVoiceProviderFilter}
                  options={voiceProviderOptions}
                />
              </div>
              <div className="sm:col-span-3">
                <Dropdown
                  clearable
                  placeholder="All languages"
                  value={voiceLangFilter}
                  onChange={setVoiceLangFilter}
                  options={LANGUAGE_OPTIONS.map((l) => ({
                    value: l.value,
                    label: l.shortLabel,
                    badge: l.badge,
                  }))}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <DataTable
                className="rounded-none border-0"
                data={filteredVoices}
                loading={voicesAdminQuery.isLoading}
                rowKey={(v) => v.id}
                defaultPageSize={10}
                itemLabel="voices"
                emptyTitle="No matching voice presets"
                emptyDescription="Adjust your search/language filter or add a new provider voice preset."
                columns={[
                  {
                    key: "display_name",
                    header: "Voice",
                    sortable: true,
                    sortValue: (v) => v.display_name,
                    render: (v) => (
                      <div>
                        <p className="font-medium text-zinc-100">{v.display_name}</p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {v.provider_key} · {v.voice_code}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: "language",
                    header: "Lang",
                    sortable: true,
                    sortValue: (v) => v.language,
                    render: (v) => (
                      <div className="inline-flex items-center gap-1">
                        <Badge variant="brand">{v.language.toUpperCase()}</Badge>
                        {v.provider_key === "elevenlabs" && (
                          <Badge variant="neutral">Multi</Badge>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "status",
                    header: "Status",
                    sortable: true,
                    sortValue: (v) => (v.is_active ? 1 : 0),
                    render: (v) => (
                      <Badge variant={v.is_active ? "approved" : "neutral"} dot>
                        {v.is_active ? "Active" : "Disabled"}
                      </Badge>
                    ),
                  },
                  {
                    key: "actions",
                    header: "Action",
                    align: "right",
                    render: (v) => (
                      <div
                        className="inline-flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          size="icon"
                          variant={samplePlayingKey === v.id ? "primary" : "ghost"}
                          title={samplePlayingKey === v.id ? "Stop voice preview" : "Preview voice sample"}
                          aria-label={samplePlayingKey === v.id ? "Stop voice preview" : "Preview voice sample"}
                          loading={sampleLoadingKey === v.id}
                          leftIcon={
                            samplePlayingKey === v.id ? (
                              <Square className="h-3 w-3" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )
                          }
                          onClick={() => void toggleSample(v.id, `/api/v1/admin/voices/${v.id}/preview`)}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Edit voice preset"
                          aria-label="Edit voice preset"
                          leftIcon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openVoiceModal(v)}
                        />
                        <Button
                          size="sm"
                          variant={v.is_active ? "outline" : "secondary"}
                          onClick={() => setToggleVoiceTarget(v)}
                        >
                          {v.is_active ? "Disable" : "Enable"}
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Submenu: Users & Station Admins */}
      {activeSection === "users" && (
        <div className="space-y-3">
          <Card>
            <CardContent className="p-3">
              <Input
                placeholder="Search by user name, email, or station role..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                leftAddon={<Search className="h-3.5 w-3.5" />}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <DataTable
                className="rounded-none border-0"
                data={filteredUsers}
                loading={usersQuery.isLoading}
                rowKey={(u) => u.id}
                defaultPageSize={10}
                itemLabel="users"
                columns={[
                  {
                    key: "user",
                    header: "User",
                    sortable: true,
                    sortValue: (u) => u.full_name,
                    render: (u) => (
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-zinc-100">{u.full_name}</p>
                          {u.is_platform_admin && <Badge variant="brand">Superadmin</Badge>}
                        </div>
                        <p className="text-xs text-zinc-400">{u.email}</p>
                      </div>
                    ),
                  },
                  {
                    key: "stations",
                    header: "Station Assignments",
                    render: (u) =>
                      u.memberships.length === 0 ? (
                        <span className="text-xs text-zinc-500">No stations assigned</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {u.memberships.map((m) => (
                            <Badge
                              key={m.membership_id}
                              variant={
                                !m.is_active
                                  ? "failed"
                                  : m.role === "station_admin"
                                    ? "review"
                                    : "neutral"
                              }
                            >
                              {m.station_name} · {m.role.replace("_", " ")}
                            </Badge>
                          ))}
                        </div>
                      ),
                  },
                  {
                    key: "status",
                    header: "Account",
                    sortable: true,
                    sortValue: (u) => (u.is_active ? 1 : 0),
                    render: (u) => (
                      <Badge variant={u.is_active ? "approved" : "failed"} dot>
                        {u.is_active ? "Active" : "Deactivated"}
                      </Badge>
                    ),
                  },
                  {
                    key: "actions",
                    header: "Actions",
                    align: "right",
                    render: (u) => (
                      <div className="inline-flex gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setAssignUser(u);
                            setAssignStationId(stationsQuery.data?.[0]?.id ?? "");
                            setAssignRole("station_admin");
                          }}
                        >
                          Assign Station
                        </Button>
                        {u.id !== user.id && (
                          <Button
                            size="sm"
                            variant={u.is_active ? "outline" : "secondary"}
                            onClick={() => setToggleUserTarget(u)}
                          >
                            {u.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Submenu: Stations */}
      {activeSection === "stations" && (
        <Card>
          <CardContent className="p-0">
            <DataTable
              className="rounded-none border-0"
              data={stationsQuery.data ?? []}
              loading={stationsQuery.isLoading}
              rowKey={(s) => s.id}
              defaultPageSize={10}
              itemLabel="stations"
              columns={[
                {
                  key: "name",
                  header: "Station",
                  sortable: true,
                  sortValue: (s) => s.name,
                  render: (s) => (
                    <div>
                      <p className="font-medium text-zinc-100">{s.name}</p>
                      <p className="font-mono text-[11px] text-zinc-500">{s.slug}</p>
                    </div>
                  ),
                },
                {
                  key: "lang",
                  header: "Default Language",
                  sortable: true,
                  sortValue: (s) => s.default_language,
                  render: (s) => (
                    <Badge variant="brand">
                      {getLanguageLabel(s.default_language)}
                    </Badge>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  align: "right",
                  render: (s) => (
                    <Badge variant={s.is_active ? "approved" : "failed"} dot>
                      {s.is_active ? "Active" : "Suspended"}
                    </Badge>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {/* Edit Provider Modal */}
      <Modal
        open={Boolean(editProvider)}
        onClose={() => setEditProvider(null)}
        title={editProvider ? `Configure ${editProvider.display_name}` : "Provider"}
        description="API keys are encrypted in PostgreSQL and applied immediately."
        footer={
          <div className="flex w-full items-center justify-between">
            {editProvider?.has_api_key ? (
              <Button
                size="sm"
                variant="danger"
                loading={saveProviderMutation.isPending}
                onClick={() => saveProviderMutation.mutate({ clearKey: true })}
              >
                Clear Key
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditProvider(null)}>
                Cancel
              </Button>
              <Button
                loading={saveProviderMutation.isPending}
                onClick={() => saveProviderMutation.mutate({})}
              >
                Save Config
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="API Key (leave blank to keep existing)"
            type="password"
            placeholder={editProvider?.masked_api_key || "Paste provider API key..."}
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
          />
          <Input
            label="Model Name"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
          />
          <Input
            label="Base URL (Optional, for OpenAI-compatible / Ollama)"
            placeholder="https://api.openai.com/v1"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
          <div className="flex flex-wrap gap-4 pt-1 text-xs text-zinc-200">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="rounded border-white/20 bg-[#16181D]"
              />
              Enable this provider
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded border-white/20 bg-[#16181D]"
              />
              Set as default ({editProvider?.category.toUpperCase()})
            </label>
          </div>
        </div>
      </Modal>

      {/* Create User / Station Admin Modal */}
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Create User or Station Admin"
        description="Superadmins can create Station Admins, Reviewers, RJs, or another Superadmin."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateUserOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createUserMutation.isPending}
              disabled={!newEmail.trim() || !newFullName.trim() || newPassword.length < 8}
              onClick={() => createUserMutation.mutate()}
            >
              Create Account
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Full Name"
            placeholder="Meera Nair"
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
          />
          <Input
            label="Email"
            type="email"
            placeholder="meera@station.fm"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          <Input
            label="Initial Password (min 8 chars)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Assign Station (Optional)"
              searchable
              clearable
              placeholder="Select station..."
              value={newStationId}
              onChange={setNewStationId}
              options={(stationsQuery.data ?? []).map((s) => ({
                value: s.id,
                label: s.name,
                badge: s.default_language.toUpperCase(),
              }))}
            />
            <Dropdown
              label="Station Role"
              disabled={!newStationId}
              value={newRole}
              onChange={(v) => setNewRole(v as "station_admin" | "reviewer" | "rj")}
              options={[
                { value: "station_admin", label: "Station Admin" },
                { value: "reviewer", label: "Reviewer" },
                { value: "rj", label: "RJ (Creator)" },
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Preferred Language"
              value={newLang}
              onChange={(v) => setNewLang(v as SupportedLanguage)}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.shortLabel,
                badge: l.badge,
              }))}
            />
            <label className="flex cursor-pointer items-center gap-2 pt-6 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={newIsPlatformAdmin}
                onChange={(e) => setNewIsPlatformAdmin(e.target.checked)}
              />
              Grant Platform Superadmin access
            </label>
          </div>
        </div>
      </Modal>

      {/* Assign Station Modal */}
      <Modal
        open={Boolean(assignUser)}
        onClose={() => setAssignUser(null)}
        size="sm"
        title={`Assign Station — ${assignUser?.full_name ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignUser(null)}>
              Cancel
            </Button>
            <Button
              loading={assignStationMutation.isPending}
              disabled={!assignStationId}
              onClick={() => assignStationMutation.mutate()}
            >
              Save Assignment
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Dropdown
            label="Radio Station"
            searchable
            value={assignStationId}
            onChange={setAssignStationId}
            options={(stationsQuery.data ?? []).map((s) => ({
              value: s.id,
              label: s.name,
            }))}
          />
          <Dropdown
            label="Role"
            value={assignRole}
            onChange={(v) => setAssignRole(v as "station_admin" | "reviewer" | "rj")}
            options={[
              { value: "station_admin", label: "Station Admin" },
              { value: "reviewer", label: "Reviewer" },
              { value: "rj", label: "RJ (Creator)" },
            ]}
          />
        </div>
      </Modal>

      {/* Create Station Modal */}
      <Modal
        open={createStationOpen}
        onClose={() => setCreateStationOpen(false)}
        size="sm"
        title="Create Radio Station"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateStationOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={createStationMutation.isPending}
              disabled={!stationName.trim() || !stationSlug.trim()}
              onClick={() => createStationMutation.mutate()}
            >
              Create Station
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Station Name"
            placeholder="Club FM Thrissur"
            value={stationName}
            onChange={(e) => setStationName(e.target.value)}
          />
          <Input
            label="Station Slug"
            placeholder="club-fm-thrissur"
            value={stationSlug}
            onChange={(e) => setStationSlug(e.target.value)}
          />
          <Dropdown
            label="Default Language"
            value={stationLang}
            onChange={(v) => setStationLang(v as SupportedLanguage)}
            options={LANGUAGE_OPTIONS.map((l) => ({
              value: l.value,
              label: l.shortLabel,
              badge: l.badge,
            }))}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(toggleUserTarget)}
        onClose={() => setToggleUserTarget(null)}
        onConfirm={() => toggleUserTarget && toggleUserActiveMutation.mutate(toggleUserTarget)}
        loading={toggleUserActiveMutation.isPending}
        title={toggleUserTarget?.is_active ? "Deactivate User Account?" : "Reactivate User Account?"}
        description={
          toggleUserTarget?.is_active
            ? `${toggleUserTarget.email} will immediately lose access and all active sessions will be revoked.`
            : `${toggleUserTarget?.email ?? ""} will regain access to assigned stations.`
        }
        confirmLabel={toggleUserTarget?.is_active ? "Deactivate" : "Reactivate"}
        variant={toggleUserTarget?.is_active ? "danger" : "primary"}
      />

      <ConfirmModal
        open={Boolean(toggleVoiceTarget)}
        onClose={() => setToggleVoiceTarget(null)}
        onConfirm={() => toggleVoiceTarget && toggleVoiceMutation.mutate(toggleVoiceTarget)}
        loading={toggleVoiceMutation.isPending}
        title={toggleVoiceTarget?.is_active ? "Disable Voice Preset?" : "Enable Voice Preset?"}
        description={
          toggleVoiceTarget?.is_active
            ? `"${toggleVoiceTarget.display_name}" will be hidden from Voice Studio for all stations. Previously generated audio remains intact.`
            : `"${toggleVoiceTarget?.display_name ?? ""}" will become selectable in Voice Studio again.`
        }
        confirmLabel={toggleVoiceTarget?.is_active ? "Disable" : "Enable"}
        variant={toggleVoiceTarget?.is_active ? "danger" : "primary"}
      />

      {/* Add / Edit TTS Voice Preset Modal */}
      <Modal
        open={voiceModalOpen}
        onClose={() => {
          setVoiceModalOpen(false);
          setEditingVoice(null);
        }}
        size="md"
        title={editingVoice ? "Edit TTS Voice Preset" : "Add TTS Voice Preset"}
        description={
          editingVoice
            ? "Update voice display label, language, provider voice ID, or metadata."
            : "Register a provider voice ID for use in Voice Studio."
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setVoiceModalOpen(false);
                setEditingVoice(null);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={saveVoiceMutation.isPending}
              disabled={!voiceCode.trim() || !voiceDisplayName.trim()}
              onClick={() => saveVoiceMutation.mutate()}
            >
              {editingVoice ? "Save Changes" : "Add Voice"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Dropdown
              label="Provider"
              value={voiceProviderKey}
              onChange={setVoiceProviderKey}
              options={[
                { value: "lares", label: "Lares Voice Platform" },
                { value: "edge_tts", label: "Edge TTS (Free Zero-Key)" },
                { value: "sarvam", label: "Sarvam AI (Bulbul)" },
                { value: "google_tts", label: "Google Cloud TTS" },
                { value: "azure_speech", label: "Azure AI Speech" },
                { value: "elevenlabs", label: "ElevenLabs" },
              ]}
            />
            <Dropdown
              label="Language"
              value={voiceLang}
              onChange={(v) => setVoiceLang(v as SupportedLanguage)}
              options={LANGUAGE_OPTIONS.map((l) => ({
                value: l.value,
                label: l.shortLabel,
                badge: l.badge,
              }))}
            />
          </div>
          <Input
            label="Display Name"
            placeholder="e.g. Kavya — Warm Malayalam Evening"
            value={voiceDisplayName}
            onChange={(e) => setVoiceDisplayName(e.target.value)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Provider Voice ID / Code"
              placeholder="e.g. ml-IN-SobhanaNeural or meera"
              value={voiceCode}
              onChange={(e) => setVoiceCode(e.target.value)}
            />
            <Input
              label="Gender / Tag"
              placeholder="Female / Male"
              value={voiceGender}
              onChange={(e) => setVoiceGender(e.target.value)}
            />
          </div>
          <Input
            label="Description (Optional)"
            placeholder="Best suited for evening drive shows..."
            value={voiceDesc}
            onChange={(e) => setVoiceDesc(e.target.value)}
          />
        </div>
      </Modal>

      {activeSection === "providers" &&
        !providersQuery.isLoading &&
        !(providersQuery.data ?? []).some((p) => p.is_enabled) && (
        <Alert variant="warning" title="No External AI Provider Enabled Yet">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            AI Script Assistant is currently running on the offline template fallback until you enable Gemini, OpenAI, or Anthropic above.
          </span>
        </Alert>
      )}
    </div>
  );
}
