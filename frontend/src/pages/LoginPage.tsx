import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Lock, Mail, Radio } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  PageLoader,
  useToast,
} from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const showDemoAccess =
    import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO_LOGIN !== "false";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return <PageLoader label="Checking studio session..." />;
  }

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await login(email, password);
      toast({
        title: `Welcome, ${profile.full_name}`,
        description: "Station workspace is ready.",
        variant: "success",
      });
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in right now.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#131417] px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-600 text-white shadow-sm">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-zinc-100">Broadly AI</h1>
            <p className="text-xs text-zinc-400">Create. Voice. Broadcast.</p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Sign in to your station</CardTitle>
            <CardDescription>Malayalam, Tamil & English Radio Production Studio</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <Alert variant="error" title="Sign in failed" onDismiss={() => setError(null)}>
                  {error}
                </Alert>
              )}

              <Input
                label="Work Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                leftAddon={<Mail className="h-4 w-4" />}
                placeholder="rj@station.fm"
              />

              <Input
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                leftAddon={<Lock className="h-4 w-4" />}
                placeholder="••••••••••••"
              />

              <Button type="submit" className="w-full" loading={submitting}>
                Sign In
              </Button>
            </form>

            {showDemoAccess && (
              <Alert variant="info" title="Quick Demo Access (Dev Only)" className="mt-4">
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEmail("rj.malayalam@broadly.ai");
                      setPassword("BroadlyRJ!2026");
                    }}
                  >
                    Fill RJ Account
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEmail("admin@broadly.ai");
                      setPassword("BroadlyAdmin!2026");
                    }}
                  >
                    Fill Admin Account
                  </Button>
                </div>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
