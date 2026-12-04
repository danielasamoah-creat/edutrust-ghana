import React, {useState} from 'react';
import {X} from 'lucide-react';
import type {AuthUser} from '../types';
import {authFetch, setSessionToken} from '../utils/authSession';
import {apiFetch} from '../utils/apiConfig';

interface AuthModalProps {
  bootstrapRequired: boolean;
  emailResetAvailable?: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  bootstrapRequired,
  emailResetAvailable = false,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'bootstrap' | 'resetRequest' | 'resetConfirm'>(
    bootstrapRequired ? 'bootstrap' : 'login'
  );
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authFetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email, full_name: fullName, password}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not create administrator account.');
        return;
      }
      setSessionToken(data.sessionToken || null);
      onAuthenticated(data.user);
    } catch {
      setError('Network error while configuring administrator account.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email, password, mfaCode: mfaRequired ? mfaCode : undefined}),
      });
      const data = await res.json();
      if (data.mfaRequired && !res.ok) {
        setMfaRequired(true);
        setError(data.error || 'Enter your 6-digit MFA code.');
        return;
      }
      if (data.mfaRequired && !data.user) {
        setMfaRequired(true);
        setInfo('Two-factor authentication is enabled on this account. Enter your 6-digit authenticator code.');
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Sign in failed.');
        return;
      }
      if (data.user?.role === 'public_user') {
        await authFetch('/api/auth/logout', {method: 'POST'}).catch(() => {});
        setSessionToken(null);
        setError('This account is registered as a Student account and cannot access the Staff & Administrator Workspace.');
        return;
      }
      setSessionToken(data.sessionToken || null);
      onAuthenticated(data.user);
    } catch {
      setError('Unable to reach authentication server. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/password-reset-request', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Reset request failed.');
        return;
      }
      setInfo(data.message);
      setMode('resetConfirm');
    } catch {
      setError('Network error while requesting password reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/password-reset-confirm', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email, resetCode, newPassword: password}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not reset password.');
        return;
      }
      setInfo(data.message);
      setPassword('');
      setResetCode('');
      setMode('login');
    } catch {
      setError('Network error while confirming password reset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/65 p-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-xl border border-[#E0E0E1] bg-white shadow-xl">
        <div className="flex items-start justify-between bg-gradient-to-r from-[#0B0B60] to-[#2B40B6] px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg"
              alt="EduTrust Ghana"
              className="h-11 w-11 shrink-0 rounded-lg border border-[#D4AF37]/70 bg-white p-0.5 object-contain"
            />
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                {mode === 'bootstrap'
                  ? 'EduTrust Ghana · First-Time Admin Setup'
                  : mode === 'login'
                    ? 'EduTrust Ghana · Staff & Educator Portal'
                    : 'EduTrust Ghana · Password Recovery'}
              </h3>
              <p className="text-xs text-[#E0E0E1]">
                Students &amp; parents do not need an account to browse public guides.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close portal dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {mode === 'bootstrap' && (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <p className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs leading-relaxed text-[#424248]">
                No administrator account exists yet. Create the initial Super Administrator credentials securely in the database (minimum 10 characters). You can subsequently create Admin, Counsellor, Content Manager, Teacher, and Viewer staff accounts.
              </p>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Administrator Full Name</label>
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Administrator Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Password (min 10 characters)</label>
                <input
                  required
                  minLength={10}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Configuring...' : 'Create Administrator Account'}
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Staff Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {mfaRequired && (
                <div>
                  <label className="block text-xs font-medium text-[#151515]">6-Digit Authenticator Code (MFA)</label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-sm tracking-widest text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                </div>
              )}
              {info && <p className="text-xs font-medium text-[#2B40B6]">{info}</p>}
              {error && <p className="text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Signing In...' : 'Sign In'}
              </button>
              <div className="flex items-center justify-between text-xs text-[#2B40B6] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfo('');
                    setMode('resetRequest');
                  }}
                  className="hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfo('');
                    setMode('resetConfirm');
                  }}
                  className="hover:underline cursor-pointer"
                >
                  Have a reset code?
                </button>
              </div>
            </form>
          )}

          {mode === 'resetRequest' && (
            <form onSubmit={handleResetRequest} className="space-y-4">
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs leading-relaxed text-[#424248]">
                {emailResetAvailable
                  ? 'Enter your staff account email to receive a single-use 30-minute reset code by email.'
                  : 'Automated SMTP email delivery is not configured on this server. Requesting recovery will guide you through safe Administrator-Assisted Recovery (or reach support on +233544660316).'}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Account Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy
                  ? 'Processing...'
                  : emailResetAvailable
                    ? 'Send Password Reset Email'
                    : 'Continue Recovery'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs text-[#2B40B6] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {mode === 'resetConfirm' && (
            <form onSubmit={handleResetConfirm} className="space-y-4">
              {info && (
                <p className="rounded-lg border border-[#2B40B6]/30 bg-[#2B40B6]/10 p-2.5 text-xs leading-relaxed text-[#0B0B60]">
                  {info}
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-[#151515]">Staff Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Single-Use Reset Code</label>
                <input
                  required
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">New Password (min 10 characters)</label>
                <input
                  required
                  minLength={10}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Updating Password...' : 'Confirm New Password'}
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs text-[#2B40B6] hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
