import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck, KeyRound, Delete, Hash } from 'lucide-react';
import { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseConfig, saveRuntimeSupabaseConfig } from '../lib/supabase';

interface AuthGateProps {
  client: SupabaseClient | null;
  onConfiguredClient: () => void;
  onContinueLocal?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  client,
  onConfiguredClient,
  onContinueLocal,
}) => {
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [awaitingOtpType, setAwaitingOtpType] = useState<'email' | 'signup' | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Runtime config fallback if deployed without VITE_* build env vars
  const [manualUrl, setManualUrl] = useState('');
  const [manualKey, setManualKey] = useState('');

  const handleGoogleSignIn = async () => {
    if (!client) return;
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const cfg = getSupabaseConfig();
      if (cfg && typeof fetch === 'function') {
        const res = await fetch(`${cfg.url}/auth/v1/settings`, {
          headers: { apikey: cfg.key },
        }).catch(() => null);
        if (res && res.ok) {
          const settings = (await res.json()) as { external?: { google?: boolean } };
          if (settings.external && settings.external.google === false) {
            setErrorMsg(
              'Google Sign-In is disabled in Supabase right now. Enable Google under Authentication → Providers in Supabase Dashboard, or sign in with your Email & Password below.'
            );
            setLoading(false);
            return;
          }
        }
      }

      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client || !email.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      if (authMode === 'magic') {
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        setAwaitingOtpType('email');
        setInfoMsg(
          'Sent! Open the Magic Link in your email OR enter the 6-digit code below.'
        );
      } else if (authMode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          setAwaitingOtpType('signup');
          setInfoMsg(
            'Account created! Tap the link in your email OR enter the 6-digit code below.'
          );
        }
      } else {
        const { error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedToken = otpCode.replace(/\s+/g, '');
    if (!client || !email.trim() || cleanedToken.length < 6) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const primaryType = awaitingOtpType ?? 'email';
      const { error } = await client.auth.verifyOtp({
        email: email.trim(),
        token: cleanedToken,
        type: primaryType,
      });
      if (error) {
        // Fallback between 'email' and 'signup' token types
        const fallbackType = primaryType === 'signup' ? 'email' : 'signup';
        const retry = await client.auth.verifyOtp({
          email: email.trim(),
          token: cleanedToken,
          type: fallbackType,
        });
        if (retry.error) throw error;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid or expired 6-digit code.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveManualConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUrl.trim().startsWith('https://') || !manualKey.trim()) {
      setErrorMsg('Enter a valid https:// Supabase Project URL and Publishable Key.');
      return;
    }
    saveRuntimeSupabaseConfig({ url: manualUrl.trim(), key: manualKey.trim() });
    onConfiguredClient();
  };

  return (
    <div className="safe-top safe-bottom flex min-h-dvh items-center justify-center bg-[#F4F5F7] px-4 py-8">
      <div className="frosted-card w-full max-w-md rounded-3xl p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-950 text-white">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-950">RupeeFlow</h1>
            <p className="text-xs text-slate-500">Private 50·25·15·10 Vault</p>
          </div>
        </div>

        {!client ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl bg-amber-50 p-3.5 text-xs text-amber-900">
              <div className="font-semibold">Cloud Sync Not Linked on This Deployment Yet</div>
              <p className="mt-1">
                Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in Vercel Environment Variables, or connect below:
              </p>
            </div>

            {errorMsg && (
              <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSaveManualConfig} className="space-y-2.5">
              <div>
                <label htmlFor="sb-url" className="mb-1 block text-xs font-medium text-slate-600">
                  Supabase Project URL
                </label>
                <input
                  id="sb-url"
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://xxxx.supabase.co"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sb-key" className="mb-1 block text-xs font-medium text-slate-600">
                  Supabase Publishable Key
                </label>
                <input
                  id="sb-key"
                  type="text"
                  value={manualKey}
                  onChange={(e) => setManualKey(e.target.value)}
                  placeholder="sb_publishable_..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="pressable min-h-[48px] w-full rounded-2xl bg-slate-950 text-sm font-semibold text-white"
              >
                Connect Cloud Login
              </button>
            </form>

            {onContinueLocal && (
              <button
                type="button"
                onClick={onContinueLocal}
                className="pressable min-h-[44px] w-full rounded-2xl bg-slate-100 text-xs font-semibold text-slate-700"
              >
                Continue Offline on This Device Only
              </button>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2 rounded-2xl bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                Your financial records are locked behind your account with Postgres Row-Level Security.
              </span>
            </div>

            {errorMsg && (
              <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div role="status" className="rounded-xl bg-blue-50 p-3 text-xs text-blue-900">
                {infoMsg}
              </div>
            )}

            {/* Google OAuth Sign-In */}
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="pressable flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 shadow-xs hover:bg-slate-50 disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.6 2.8C6 7.2 8.7 5 12 5z"
                />
                <path
                  fill="#4285F4"
                  d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.2 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.1 0 10 0 12s.6 3.9 1.6 5.6l3.6-2.8z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.3 0-6-2.2-7-5.2l-3.6 2.8C3.5 20.4 7.4 23 12 23z"
                />
              </svg>
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>or with email</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  ['signin', 'Sign In'],
                  ['signup', 'Sign Up'],
                  ['magic', 'Email Code'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAuthMode(mode);
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setAwaitingOtpType(mode === 'magic' ? 'email' : null);
                  }}
                  className={`pressable min-h-[38px] rounded-xl text-xs font-semibold ${
                    authMode === mode ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-slate-600">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {authMode !== 'magic' && (
                <div>
                  <label
                    htmlFor="auth-password"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="pressable min-h-[48px] w-full rounded-2xl bg-slate-950 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
              >
                {loading
                  ? 'Please wait...'
                  : authMode === 'magic'
                    ? 'Send Email Code / Link'
                    : authMode === 'signup'
                      ? 'Create Private Account'
                      : 'Sign In to RupeeFlow'}
              </button>
            </form>

            {(authMode === 'magic' || awaitingOtpType) && (
              <form
                onSubmit={handleVerifyOtp}
                className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 p-3"
              >
                <label htmlFor="auth-otp" className="block text-xs font-medium text-slate-700">
                  Already got a 6-digit email code?
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Hash className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="6-digit code"
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm tracking-widest text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || otpCode.length < 6 || !email.trim()}
                    className="pressable min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Verify Code
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface PinLockScreenProps {
  onUnlock: (pin: string) => Promise<boolean>;
  onSignOut?: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlock, onSignOut }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleDigit = async (digit: string) => {
    if (pin.length >= 4) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError(false);

    if (next.length === 4) {
      const ok = await onUnlock(next);
      if (!ok) {
        setError(true);
        setPin('');
      }
    }
  };

  return (
    <div className="safe-top safe-bottom flex min-h-dvh items-center justify-center bg-[#F4F5F7] px-4">
      <div className="frosted-card w-full max-w-xs rounded-3xl p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-white">
          <Lock className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-lg font-bold text-slate-950">Enter 4-Digit PIN</h2>
        <p className="mt-1 text-xs text-slate-500">
          {error ? 'Incorrect PIN. Try again.' : 'Unlock RupeeFlow on this phone'}
        </p>

        <div className="my-5 flex justify-center gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full transition-colors ${
                idx < pin.length ? 'bg-slate-950' : error ? 'bg-rose-300' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void handleDigit(d)}
              className="pressable flex min-h-[52px] items-center justify-center rounded-2xl bg-slate-100 text-lg font-semibold text-slate-950 hover:bg-slate-200"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => void handleDigit('0')}
            className="pressable flex min-h-[52px] items-center justify-center rounded-2xl bg-slate-100 text-lg font-semibold text-slate-950 hover:bg-slate-200"
          >
            0
          </button>
          <button
            type="button"
            aria-label="Backspace PIN"
            onClick={() => setPin((p) => p.slice(0, -1))}
            className="pressable flex min-h-[52px] items-center justify-center rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="mt-4 text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Sign Out Account
          </button>
        )}
      </div>
    </div>
  );
};
