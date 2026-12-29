"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Send, Lock, Mail, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ThemeToggle } from "@/components/ThemeProvider";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const unauthorizedError = searchParams.get("error") === "unauthorized";

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    unauthorizedError
      ? "This account is not authorized as admin. Please sign in with the configured ADMIN_EMAIL."
      : null
  );
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const supabase = createClient();

      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
        router.push("/");
        router.refresh();
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) throw signUpError;

        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setMessage(
            "Admin account created! Check your email to confirm your address, or disable email confirmation in Supabase Auth settings for instant login."
          );
          setMode("signin");
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div style={{ position: "fixed", top: "1.25rem", right: "1.25rem" }}>
        <ThemeToggle />
      </div>

      <div className="auth-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.7rem", marginBottom: "1.5rem" }}>
          <span className="brand-mark" style={{ width: 38, height: 38, borderRadius: 10 }}>
            <Send size={18} strokeWidth={2.4} />
          </span>
          <div>
            <h1 style={{ fontSize: "1.35rem", fontWeight: 700 }}>OJT Dispatch</h1>
            <p className="small-muted">Admin Portal &middot; AI Email Automation</p>
          </div>
        </div>

        <div className="segmented" style={{ marginBottom: "1.25rem" }}>
          <button
            type="button"
            className={`segmented-btn ${mode === "signin" ? "active" : ""}`}
            onClick={() => {
              setMode("signin");
              setError(null);
              setMessage(null);
            }}
          >
            Admin Sign In
          </button>
          <button
            type="button"
            className={`segmented-btn ${mode === "signup" ? "active" : ""}`}
            onClick={() => {
              setMode("signup");
              setError(null);
              setMessage(null);
            }}
          >
            First-Time Setup
          </button>
        </div>

        {error ? (
          <div className="alert alert-danger" style={{ marginBottom: "1rem" }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        ) : null}

        {message ? (
          <div className="alert alert-success" style={{ marginBottom: "1rem" }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{message}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="stack" style={{ gap: "1rem" }}>
          <div className="field">
            <label htmlFor="admin-email" className="field-label">
              Admin Email
            </label>
            <div style={{ position: "relative" }}>
              <Mail
                size={16}
                style={{
                  position: "absolute",
                  left: "0.85rem",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                }}
              />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                className="input"
                style={{ paddingLeft: "2.5rem" }}
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="admin-password" className="field-label">
              Password
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={16}
                style={{
                  position: "absolute",
                  left: "0.85rem",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--text-muted)",
                }}
              />
              <input
                id="admin-password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                className="input"
                style={{ paddingLeft: "2.5rem" }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: "100%", padding: "0.75rem 1rem", marginTop: "0.25rem" }}
          >
            {loading ? <Loader2 size={16} className="spin" /> : null}
            <span>
              {mode === "signin" ? "Sign In to Workspace" : "Create Admin Account"}
            </span>
          </button>
        </form>

        <p className="small-muted" style={{ marginTop: "1.25rem", textAlign: "center", lineHeight: 1.5 }}>
          Tip: Set <span className="mono">ADMIN_EMAIL</span> in your Vercel environment
          variables to lock this portal exclusively to your email.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="auth-page" />}>
      <LoginForm />
    </Suspense>
  );
}
