import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, StationMembershipSummary, UserProfile } from "@/lib/api";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  activeStation: StationMembershipSummary | null;
  setActiveStationId: (stationId: string) => void;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ACTIVE_STATION_KEY = "broadly_active_station_id";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeStationId, setActiveStationIdState] = useState<string | null>(
    () => localStorage.getItem(ACTIVE_STATION_KEY)
  );

  const syncStationSelection = useCallback((profile: UserProfile | null) => {
    if (!profile || profile.stations.length === 0) {
      setActiveStationIdState(null);
      localStorage.removeItem(ACTIVE_STATION_KEY);
      return;
    }
    const stored = localStorage.getItem(ACTIVE_STATION_KEY);
    const valid = profile.stations.some((s) => s.station_id === stored);
    const chosen = valid && stored ? stored : profile.stations[0].station_id;
    setActiveStationIdState(chosen);
    localStorage.setItem(ACTIVE_STATION_KEY, chosen);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const profile = await apiFetch<UserProfile>("/auth/me");
      setUser(profile);
      syncStationSelection(profile);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [syncStationSelection]);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const setActiveStationId = useCallback((stationId: string) => {
    setActiveStationIdState(stationId);
    localStorage.setItem(ACTIVE_STATION_KEY, stationId);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const profile = await apiFetch<UserProfile>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setUser(profile);
      syncStationSelection(profile);
      return profile;
    },
    [syncStationSelection]
  );

  const logout = useCallback(async () => {
    await apiFetch<void>("/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setActiveStationIdState(null);
    localStorage.removeItem(ACTIVE_STATION_KEY);
  }, []);

  const activeStation =
    user?.stations.find((s) => s.station_id === activeStationId) ?? user?.stations[0] ?? null;

  return (
    <AuthContext.Provider
      value={{ user, loading, activeStation, setActiveStationId, login, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
