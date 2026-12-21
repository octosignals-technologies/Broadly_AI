import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PageLoader, ToastProvider } from "@/components/ui";
import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { AIAssistantPage } from "@/pages/AIAssistantPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { AudioLibraryPage } from "@/pages/AudioLibraryPage";
import { ComponentsShowcasePage } from "@/pages/ComponentsShowcasePage";
import { ConfigurationsPage } from "@/pages/ConfigurationsPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { ReviewsPage } from "@/pages/ReviewsPage";
import { ScriptDetailPage } from "@/pages/ScriptDetailPage";
import { ScriptsPage } from "@/pages/ScriptsPage";
import { StudioToolsPage } from "@/pages/StudioToolsPage";
import { TeamPage } from "@/pages/TeamPage";
import { VoiceStudioPage } from "@/pages/VoiceStudioPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageLoader label="Loading your station workspace..." />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <AppShell>{children}</AppShell>;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageLoader label="Connecting to Broadly AI..." />;
  }
  return <Navigate to={user ? "/dashboard" : "/login"} replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* No public landing page: route straight to Sign In or Workspace */}
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ai-assistant"
                element={
                  <ProtectedRoute>
                    <AIAssistantPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/scripts"
                element={
                  <ProtectedRoute>
                    <ScriptsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/scripts/:scriptId"
                element={
                  <ProtectedRoute>
                    <ScriptDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/voice-studio"
                element={
                  <ProtectedRoute>
                    <VoiceStudioPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/audio"
                element={
                  <ProtectedRoute>
                    <AudioLibraryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/studio-tools"
                element={
                  <ProtectedRoute>
                    <StudioToolsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute>
                    <AnalyticsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reviews"
                element={
                  <ProtectedRoute>
                    <ReviewsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/team"
                element={
                  <ProtectedRoute>
                    <TeamPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/configurations"
                element={<Navigate to="/configurations/providers" replace />}
              />
              <Route
                path="/configurations/:section"
                element={
                  <ProtectedRoute>
                    <ConfigurationsPage />
                  </ProtectedRoute>
                }
              />
              {/* Dedicated UI Components Showcase (direct URL access) */}
              <Route path="/components" element={<ComponentsShowcasePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
