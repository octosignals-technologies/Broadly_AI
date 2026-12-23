import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  BookOpen,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Headphones,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { ConfirmModal, Dropdown, Modal, Button, EmptyState, useToast } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch, NotificationOut } from "@/lib/api";
import { cn } from "@/components/ui/cn";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, activeStation, setActiveStationId, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const isOnConfigurations = location.pathname.startsWith("/configurations");

  const [collapsed, setCollapsed] = useState(false);
  const [configMenuOpen, setConfigMenuOpen] = useState(isOnConfigurations);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOnConfigurations) {
      setConfigMenuOpen(true);
    }
  }, [isOnConfigurations]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [profileMenuOpen]);

  const stationId = activeStation?.station_id;
  const isReviewer =
    activeStation?.role === "station_admin" || activeStation?.role === "reviewer";
  const isStationAdmin = activeStation?.role === "station_admin";

  const notificationsQuery = useQuery({
    queryKey: ["notifications", stationId],
    queryFn: () => apiFetch<NotificationOut[]>(`/stations/${stationId}/notifications`),
    enabled: Boolean(stationId),
    refetchInterval: 30000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/stations/${stationId}/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/stations/${stationId}/notifications/read-all`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications", stationId] }),
  });

  const unreadCount = (notificationsQuery.data ?? []).filter((n) => !n.is_read).length;

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      toast({ title: "Signed out", description: "Your session has been closed.", variant: "info" });
      navigate("/login");
    } finally {
      setLoggingOut(false);
      setLogoutModalOpen(false);
    }
  };

  const studioNavItems = [
    { to: "/dashboard", label: "Workspace", icon: LayoutDashboard },
    { to: "/scripts", label: "Scripts", icon: FileText },
    ...(isReviewer ? [{ to: "/reviews", label: "Review Queue", icon: CheckSquare }] : []),
    { to: "/voice-studio", label: "Voice Studio", icon: Mic },
    { to: "/audio", label: "Audio Library", icon: Headphones },
  ];

  const stationOpsItems = [
    { to: "/studio-tools", label: "Studio Kit", icon: BookOpen },
    { to: "/analytics", label: "Analytics", icon: BarChart3 },
    ...(isStationAdmin ? [{ to: "/team", label: "Station Team", icon: Users }] : []),
  ];

  const configSubItems = [
    { to: "/configurations/providers", label: "API Keys & Providers", icon: KeyRound },
    { to: "/configurations/voices", label: "Voice Catalog", icon: Mic },
    { to: "/configurations/users", label: "Users & Admins", icon: Users },
    { to: "/configurations/stations", label: "Stations", icon: Radio },
  ];

  const initials =
    user?.full_name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U";

  const renderSidebar = (isMobile = false) => {
    const compact = !isMobile && collapsed;

    return (
      <div className="flex h-full flex-col p-2.5 text-zinc-400">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
          <div
            className={cn(
              "flex h-8 items-center",
              compact ? "justify-center" : "justify-between px-1.5"
            )}
          >
            <Link to="/dashboard" className="flex min-w-0 items-center gap-2">
              <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-orange-600 text-white shadow-sm">
                <Radio className="h-3.5 w-3.5" />
              </div>
              {!compact && (
                <span className="truncate text-sm font-semibold tracking-tight text-zinc-100">
                  Broadly AI
                </span>
              )}
            </Link>

            {!isMobile && (
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
                className="rounded p-1 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
              >
                {compact ? (
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                ) : (
                  <PanelLeftClose className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>

          {[
            { label: "Studio", ariaLabel: "Studio production navigation", items: studioNavItems, bordered: false },
            { label: "Station", ariaLabel: "Station management navigation", items: stationOpsItems, bordered: true },
          ].map((section) => (
            <div
              key={section.label}
              className={cn("space-y-1", section.bordered && "border-t border-white/[0.06] pt-3")}
            >
              {!compact && (
                <div className="px-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {section.label}
                  </p>
                </div>
              )}
              <nav className="space-y-0.5" aria-label={section.ariaLabel}>
                {section.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    title={compact ? label : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                        compact ? "justify-center" : "gap-2.5",
                        isActive
                          ? "bg-orange-500/15 text-orange-200"
                          : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!compact && <span>{label}</span>}
                  </NavLink>
                ))}
              </nav>
            </div>
          ))}

          {user?.is_platform_admin && (
            <div className="space-y-1 border-t border-white/[0.06] pt-3">
              {!compact && (
                <div className="px-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Superadmin
                  </p>
                </div>
              )}
              <nav className="space-y-0.5" aria-label="Superadmin navigation">
                <button
                  type="button"
                  title={compact ? "Configurations" : undefined}
                  aria-expanded={!compact ? configMenuOpen : undefined}
                  onClick={() => {
                    if (compact) {
                      setCollapsed(false);
                      setConfigMenuOpen(true);
                      if (!isOnConfigurations) navigate("/configurations/providers");
                    } else {
                      setConfigMenuOpen((prev) => !prev);
                    }
                  }}
                  className={cn(
                    "flex w-full items-center rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                    compact ? "justify-center" : "justify-between",
                    isOnConfigurations
                      ? "bg-orange-500/15 text-orange-200"
                      : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Settings className="h-4 w-4 shrink-0" />
                    {!compact && <span>Configurations</span>}
                  </span>
                  {!compact &&
                    (configMenuOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    ))}
                </button>

                {!compact && configMenuOpen && (
                  <div className="ml-3 space-y-0.5 border-l border-white/[0.08] pl-2.5 pt-0.5">
                    {configSubItems.map(({ to, label, icon: SubIcon }) => (
                      <NavLink
                        key={to}
                        to={to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors",
                            isActive
                              ? "bg-orange-500/15 text-orange-200"
                              : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                          )
                        }
                      >
                        <SubIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </nav>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#131417] text-zinc-100">
      <aside
        className={cn(
          "hidden h-full shrink-0 border-r border-white/[0.06] bg-[#18191E] transition-all duration-150 lg:block",
          collapsed ? "w-14" : "w-52"
        )}
      >
        {renderSidebar(false)}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-56 border-r border-white/[0.06] bg-[#18191E]">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-2.5 top-2.5 rounded-md p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex h-full min-w-0 flex-1 flex-col">
        <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.06] bg-[#18191E] px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {user && user.stations.length > 0 ? (
              <div className="w-48 sm:w-52">
                <Dropdown
                  size="sm"
                  subtle
                  searchable={user.stations.length > 4}
                  searchPlaceholder="Switch station..."
                  value={activeStation?.station_id ?? ""}
                  onChange={(stationId) => setActiveStationId(stationId)}
                  options={user.stations.map((s) => ({
                    value: s.station_id,
                    label: s.station_name,
                    badge: s.role === "station_admin" ? "ADMIN" : s.role.toUpperCase(),
                    keywords: `${s.station_name} ${s.station_slug} ${s.role}`,
                  }))}
                />
              </div>
            ) : (
              <span className="text-xs font-semibold text-zinc-200">Broadly AI</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-xs">
            {stationId && (
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Open notifications"
                className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#18191E] text-zinc-300 transition hover:border-white/[0.16] hover:bg-[#1F2127] hover:text-white"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-600 px-1 text-[10px] font-semibold text-white ring-2 ring-[#131417]">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            {user && (
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((open) => !open)}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  className={cn(
                    "group flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#18191E] py-1 pl-1 pr-2.5 text-left transition",
                    "hover:border-white/[0.16] hover:bg-[#1F2127]",
                    profileMenuOpen && "border-orange-500/40 bg-[#1F2127] ring-2 ring-orange-500/15"
                  )}
                >
                  <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-[10px] font-bold tracking-tight text-white shadow-sm ring-1 ring-orange-300/25">
                    {initials}
                    <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#18191E]" />
                  </div>
                  <div className="hidden min-w-0 sm:block">
                    <p className="max-w-36 truncate text-xs font-medium leading-tight text-zinc-100">
                      {user.full_name}
                    </p>
                  </div>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 text-zinc-500 transition-transform duration-150 group-hover:text-zinc-300",
                      profileMenuOpen && "rotate-180 text-zinc-200"
                    )}
                  />
                </button>

                {profileMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-72 origin-top-right rounded-2xl border border-white/[0.1] bg-[#18191E]/95 p-2 shadow-2xl shadow-black/75 backdrop-blur-xl"
                  >
                    <div className="rounded-xl border border-white/[0.06] bg-gradient-to-br from-white/[0.05] to-transparent p-3">
                      <div className="flex items-center gap-3">
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-xs font-bold text-white shadow-md ring-2 ring-orange-400/25">
                          {initials}
                          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#18191E]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-zinc-100">
                            {user.full_name}
                          </p>
                          <p className="truncate text-xs text-zinc-400">{user.email}</p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {user.is_platform_admin && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 text-[10px] font-medium text-orange-300">
                            <ShieldCheck className="h-3 w-3 text-orange-400" />
                            Superadmin
                          </span>
                        )}
                        {activeStation && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                            <Radio className="h-2.5 w-2.5 text-zinc-400" />
                            <span className="max-w-28 truncate">{activeStation.station_name}</span>
                            <span className="uppercase text-zinc-500">
                              · {activeStation.role.replace("_", " ")}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-1.5 space-y-0.5">
                      {user.is_platform_admin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate("/configurations/providers");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/[0.05] text-zinc-400">
                            <Settings className="h-3.5 w-3.5" />
                          </span>
                          <span>Platform Configurations</span>
                        </button>
                      )}

                      {isStationAdmin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            navigate("/team");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.06] hover:text-white"
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/[0.05] text-zinc-400">
                            <Users className="h-3.5 w-3.5" />
                          </span>
                          <span>Station Team</span>
                        </button>
                      )}
                    </div>

                    <div className="my-1.5 border-t border-white/[0.06]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setLogoutModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-rose-400 transition hover:bg-rose-500/12 hover:text-rose-300"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rose-500/10 text-rose-400">
                        <LogOut className="h-3.5 w-3.5" />
                      </span>
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-3 pb-16 sm:p-4 sm:pb-16 lg:p-5 lg:pb-16">
          {children}
        </main>
      </div>

      {/* Floating Bottom-Right AI Assistant Button */}
      {location.pathname !== "/ai-assistant" && (
        <Link
          to="/ai-assistant"
          title="AI Script Assistant"
          aria-label="Open AI Script Assistant"
          className="fixed bottom-5 right-5 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-orange-600 text-white shadow-lg shadow-black/40 ring-1 ring-orange-400/30 transition hover:scale-105 hover:bg-orange-500 active:scale-95"
        >
          <Sparkles className="h-5 w-5" />
        </Link>
      )}

      {/* Notifications Modal */}
      <Modal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="Workflow Notifications"
        description="Updates for script submissions, reviews, and audio generation."
        footer={
          <>
            {unreadCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<CheckCheck className="h-3.5 w-3.5" />}
                loading={markAllReadMutation.isPending}
                onClick={() => markAllReadMutation.mutate()}
              >
                Mark all read
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setNotifOpen(false)}>
              Close
            </Button>
          </>
        }
      >
        {(notificationsQuery.data ?? []).length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5 text-zinc-400" />}
            title="No notifications yet"
            description="Script submissions, reviews, and completed audio takes for this station will appear here."
          />
        ) : (
          <div className="max-h-80 divide-y divide-white/[0.06] overflow-y-auto">
            {(notificationsQuery.data ?? []).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.is_read) markReadMutation.mutate(n.id);
                  setNotifOpen(false);
                  if (n.link_path) navigate(n.link_path);
                }}
                className={cn(
                  "flex w-full items-start justify-between gap-3 py-3 text-left transition hover:bg-white/[0.03]",
                  !n.is_read ? "text-zinc-100" : "text-zinc-400"
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-medium">{n.title}</p>
                  <p className="text-xs opacity-80">{n.message}</p>
                  <p className="text-[10px] text-zinc-500">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
                {!n.is_read && (
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-orange-500" />
                )}
              </button>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogout}
        loading={loggingOut}
        title="Sign out of Broadly AI?"
        description="Your active station session will be ended immediately."
        confirmLabel="Sign out"
        variant="danger"
      />
    </div>
  );
}
