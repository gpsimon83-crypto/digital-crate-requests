"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Mail, Lock, User, Ticket, Eye, EyeOff, ArrowRight, ArrowLeft } from "lucide-react";
import { Logo } from "@/components/site/logo";
import { createClient } from "@/lib/supabase/client";
import { AgreeNote, LegalLinks } from "@/components/site/legal-links";

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [checking, setChecking] = useState(true);
  const [enabled, setEnabled] = useState(true);

  // Invite links carry the code (?code=DCDJ-XXXXXX), so the DJ doesn't have to type it.
  const [code, setCode] = useState(() => {
    const c = params.get("code") ?? "";
    return /^[A-Za-z0-9-]{4,40}$/.test(c) ? c.toUpperCase() : "";
  });
  const [displayName, setDisplayName] = useState("");
  // A setup link (code tied to an existing DJ profile): the account joins that profile, name included.
  const [setupFor, setSetupFor] = useState<string | null>(null);
  useEffect(() => {
    const c = code.trim();
    if (!/^[A-Za-z0-9-]{8,40}$/.test(c)) return;
    const t = setTimeout(() => {
      fetch(`/api/auth/invite-info?code=${encodeURIComponent(c)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setSetupFor(d?.dj?.display_name ?? null))
        .catch(() => setSetupFor(null));
    }, 300);
    return () => clearTimeout(t);
  }, [code]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/signup-status")
      .then((r) => r.json())
      .then((d) => setEnabled(d.enabled !== false))
      .catch(() => setEnabled(true))
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, displayName: setupFor ?? displayName, email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong.");

      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;

      router.push("/dj-dashboard/bookings");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card-wrap">
        <div className="auth-card">
          <div className="mb-7 flex flex-col items-center gap-3 text-center">
            <Logo variant="icon" brand="crates-djs" size={48} />
            <div>
              <h1 className="font-display text-3xl font-light text-foreground">DJ Sign Up</h1>
              <p className="mt-1 text-xs text-muted">
                {checking ? "Checking availability..." : setupFor ? `Setting up the account for ${setupFor}.` : "Enter your invite code to create your account."}
              </p>
            </div>
          </div>

          {!checking && !enabled ? (
            <p className="text-center text-xs text-muted">
              Self-registration is currently closed. Ask your Digital Crate DJs admin to set up your account
              instead.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Invite Code
                </span>
                <div className="auth-input-wrap">
                  <Ticket size={16} />
                  <input
                    type="text"
                    required
                    placeholder="DCDJ-XXXXXX"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="auth-input uppercase"
                    style={{ textTransform: "uppercase" }}
                  />
                </div>
              </label>

              {setupFor ? (
                <p className="rounded-[10px] border border-gold/40 bg-gold-soft px-3 py-2 text-xs text-foreground">
                  This link sets up <b>{setupFor}</b>. Add your email and a password to finish.
                </p>
              ) : (
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  DJ Name
                </span>
                <div className="auth-input-wrap">
                  <User size={16} />
                  <input
                    type="text"
                    required
                    placeholder="How you're billed on events"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="auth-input"
                  />
                </div>
              </label>
              )}

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Email Address
                </span>
                <div className="auth-input-wrap">
                  <Mail size={16} />
                  <input
                    type="email"
                    required
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="auth-input"
                  />
                </div>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Password
                </span>
                <div className="auth-input-wrap">
                  <Lock size={16} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="auth-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="auth-eye-btn"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              {error && <p className="text-xs text-status-declined">{error}</p>}

              <button type="submit" disabled={submitting || checking} className="auth-submit mt-1">
                {submitting ? "Creating account..." : "Create Account"}
                {!submitting && <ArrowRight size={16} />}
              </button>
              <AgreeNote action="creating an account" className="text-center" />
            </form>
          )}

          <Link
            href="/dj-dashboard/login"
            className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-muted hover:text-gold"
          >
            <ArrowLeft size={12} /> Back to login
          </Link>
          <LegalLinks className="mt-4" />
        </div>
      </div>
    </div>
  );
}
