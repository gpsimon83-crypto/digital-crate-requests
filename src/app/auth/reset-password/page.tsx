"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Logo } from "@/components/site/logo";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}

/**
 * Landing point for password-recovery links from resetPasswordForEmail().
 * Accepts every shape Supabase can send: the session in the URL hash (the
 * Forgot password page asks for these, so they work on any device), a
 * token_hash, or a PKCE ?code= (same browser only). Shows Supabase's own
 * reason when it refused the link.
 */
function ResetForm() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const access_token = hash.get("access_token");
    const refresh_token = hash.get("refresh_token");
    const code = query.get("code");
    const tokenHash = query.get("token_hash");
    const linkError = hash.get("error_description") || query.get("error_description");

    async function establishSession() {
      const supabase = createClient();
      // Supabase sends its own reason when it refuses a link (already used, expired).
      if (linkError) {
        setSessionError(`${linkError.replace(/\+/g, " ")}. Request a new link below.`);
        return;
      }
      let failure: string | null = null;
      if (access_token && refresh_token) {
        // Links sent from the Forgot password page (any device).
        failure = (await supabase.auth.setSession({ access_token, refresh_token })).error?.message ?? null;
      } else if (tokenHash) {
        // Links from an email template that uses {{ .TokenHash }}.
        failure = (await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" })).error?.message ?? null;
      } else if (code) {
        // Older links: only work in the same browser that asked for the email.
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) failure = /verifier/i.test(error.message) ? "This link was opened in a different browser or device than the one that asked for it." : error.message;
      } else {
        // Already signed in by the link (the client can pick it up by itself).
        const { data } = await supabase.auth.getSession();
        if (!data.session) failure = "This reset link is invalid or has expired.";
      }
      if (failure) {
        setSessionError(`${failure} Request a new link below.`);
        return;
      }
      window.history.replaceState(null, "", window.location.pathname + window.location.search.replace(/([?&])(code|token_hash|type)=[^&]*/g, "$1").replace(/[?&]+$/, ""));
      setReady(true);
    }

    establishSession();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    setError(null);

    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }
    setDone(true);
    const { data } = await supabase.auth.getUser();
    setTimeout(() => {
      // Venue setup links carry ?next=/venue (also for venue managers who already had a DJ or client login).
      const next = new URLSearchParams(window.location.search).get("next") ?? "";
      router.push(data.user?.app_metadata?.role === "venue" || next === "/venue" ? "/venue" : "/dj-dashboard/bookings");
      router.refresh();
    }, 1500);
  }

  return (
    <div className="auth-page">
      <div className="auth-card-wrap">
        <div className="auth-card">
          <div className="mb-7 flex flex-col items-center gap-3 text-center">
            <Logo variant="icon" brand="crates-djs" size={48} />
            <div>
              <h1 className="font-display text-3xl font-light text-foreground">Set New Password</h1>
              <p className="mt-1 text-xs text-muted">Choose a new password for your account.</p>
            </div>
          </div>

          {sessionError ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-xs text-status-declined">{sessionError}</p>
              <Link href="/auth/forgot-password" className="auth-submit">
                Send me a new link <ArrowRight size={16} />
              </Link>
            </div>
          ) : done ? (
            <p className="text-center text-xs text-status-approved">Password updated — signing you in...</p>
          ) : !ready ? (
            <p className="text-center text-xs text-muted">Verifying link...</p>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  New Password
                </span>
                <div className="auth-input-wrap">
                  <Lock size={16} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    placeholder="Enter new password"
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

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Confirm Password
                </span>
                <div className="auth-input-wrap">
                  <Lock size={16} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    placeholder="Re-enter new password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className="auth-input"
                  />
                </div>
              </label>

              {error && <p className="text-xs text-status-declined">{error}</p>}

              <button type="submit" disabled={submitting} className="auth-submit mt-1">
                {submitting ? "Updating..." : "Update Password"}
                {!submitting && <ArrowRight size={16} />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
