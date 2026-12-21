import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Users } from "lucide-react";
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
import { apiFetch, ApiError, StationMemberOut } from "@/lib/api";

export function TeamPage() {
  const { user, activeStation } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const stationId = activeStation?.station_id;
  const isStationAdmin = activeStation?.role === "station_admin";

  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"rj" | "reviewer">("rj");
  const [lang, setLang] = useState<"ml" | "en">("ml");
  const [deactivateTarget, setDeactivateTarget] = useState<StationMemberOut | null>(null);

  if (!isStationAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const membersQuery = useQuery({
    queryKey: ["station-members", stationId],
    queryFn: () => apiFetch<StationMemberOut[]>(`/stations/${stationId}/members`),
    enabled: Boolean(stationId),
  });

  const addMutation = useMutation({
    mutationFn: () =>
      apiFetch<StationMemberOut>(`/stations/${stationId}/members`, {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          full_name: fullName.trim(),
          password,
          role,
          preferred_language: lang,
        }),
      }),
    onSuccess: async (member) => {
      toast({
        title: "Team member added",
        description: `${member.full_name} added to ${activeStation?.station_name}.`,
        variant: "success",
      });
      setAddOpen(false);
      setEmail("");
      setFullName("");
      setPassword("");
      await queryClient.invalidateQueries({ queryKey: ["station-members", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Could not add member",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (membershipId: string) =>
      apiFetch<void>(`/stations/${stationId}/members/${membershipId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      toast({
        title: "Member deactivated",
        description: "Active sessions for this member were immediately revoked.",
        variant: "info",
      });
      setDeactivateTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["station-members", stationId] });
    },
    onError: (err) => {
      toast({
        title: "Action failed",
        description: err instanceof ApiError ? err.message : "Unexpected error",
        variant: "error",
      });
    },
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Station Team</h1>
          <p className="text-xs text-zinc-400">
            Manage RJs and Reviewers for {activeStation?.station_name}.
          </p>
        </div>
        <Button size="sm" leftIcon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setAddOpen(true)}>
          Add Team User
        </Button>
      </div>

      <Alert variant="info" title="Station-Scoped Access">
        Station Admins can create and manage RJ and Reviewer accounts exclusively for their own station. Platform Superadmins manage Station Admin accounts.
      </Alert>

      <Card>
        <CardHeader className="flex items-center gap-2.5">
          <Users className="h-4 w-4 text-orange-400" />
          <div>
            <CardTitle>Members</CardTitle>
            <CardDescription>{activeStation?.station_name}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {membersQuery.isError ? (
            <div className="p-5">
              <Alert variant="error" title="Could not load members">
                {(membersQuery.error as Error).message}
              </Alert>
            </div>
          ) : (
            <DataTable
              className="rounded-none border-0"
              data={membersQuery.data ?? []}
              loading={membersQuery.isLoading}
              rowKey={(m) => m.membership_id}
              columns={[
                {
                  key: "name",
                  header: "Member",
                  render: (m) => (
                    <div>
                      <p className="font-medium text-zinc-100">{m.full_name}</p>
                      <p className="text-xs text-zinc-400">{m.email}</p>
                    </div>
                  ),
                },
                {
                  key: "role",
                  header: "Role",
                  render: (m) => (
                    <Badge variant={m.role === "station_admin" ? "review" : "neutral"}>
                      {m.role.replace("_", " ")}
                    </Badge>
                  ),
                },
                {
                  key: "lang",
                  header: "Language",
                  render: (m) => (
                    <Badge variant="brand">
                      {m.preferred_language === "ml" ? "ML" : "EN"}
                    </Badge>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (m) => (
                    <Badge variant={m.is_active ? "approved" : "failed"} dot>
                      {m.is_active ? "Active" : "Inactive"}
                    </Badge>
                  ),
                },
                {
                  key: "actions",
                  header: "Actions",
                  align: "right",
                  render: (m) =>
                    m.is_active && m.user_id !== user?.id && m.role !== "station_admin" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeactivateTarget(m)}
                      >
                        Deactivate
                      </Button>
                    ) : null,
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        size="sm"
        title="Add Station User"
        description={`Create or assign an RJ / Reviewer for ${activeStation?.station_name}.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={addMutation.isPending}
              disabled={!email.trim() || !fullName.trim() || password.length < 8}
              onClick={() => addMutation.mutate()}
            >
              Add User
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Full Name"
            placeholder="Kiran Raj (RJ)"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
          <Input
            label="Work Email"
            type="email"
            placeholder="kiran@station.fm"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Password (min 8 chars)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Dropdown
            label="Station Role"
            value={role}
            onChange={(v) => setRole(v as "rj" | "reviewer")}
            options={[
              { value: "rj", label: "RJ (Script & Audio Creator)" },
              { value: "reviewer", label: "Script Reviewer" },
            ]}
          />
          <Dropdown
            label="Preferred Language"
            value={lang}
            onChange={(v) => setLang(v as "ml" | "en")}
            options={[
              { value: "ml", label: "Malayalam", badge: "ML" },
              { value: "en", label: "English", badge: "EN" },
            ]}
          />
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget.membership_id)}
        loading={deactivateMutation.isPending}
        title="Deactivate team member?"
        description={`${deactivateTarget?.full_name ?? ""} will immediately lose access to ${activeStation?.station_name ?? "this station"}.`}
        confirmLabel="Deactivate"
        variant="danger"
      />
    </div>
  );
}
