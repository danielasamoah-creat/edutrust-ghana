import React, {useEffect, useState} from 'react';
import {AlertTriangle, Eye, EyeOff, X} from 'lucide-react';
import type {AuthUser} from '../types';
import {authFetch, setSessionTokenAsync} from '../utils/authSession';
import {apiFetch, getNativeApiConfigIssue, parseApiJson} from '../utils/apiConfig';

interface AuthModalProps {
  bootstrapRequired: boolean;
  emailResetAvailable?: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

type AuthMode = 'login' | 'register' | 'bootstrap' | 'resetRequest' | 'resetConfirm';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EDUCATION_LEVEL_OPTIONS = [
  'SHS Student',
  'JHS Student',
  'TVET / Technical Student',
  'University / Tertiary Applicant',
  'Parent / Guardian',
  'General Learner',
] as const;

export const AuthModal: React.FC<AuthModalProps> = ({
  bootstrapRequired,
  emailResetAvailable = false,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [educationLevel, setEducationLevel] = useState<string>('SHS Student');
  const [ageBracket, setAgeBracket] = useState<'18_plus' | 'under_18' | ''>('');
  const [guardianConsentGiven, setGuardianConsentGiven] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [guardianRelationship, setGuardianRelationship] = useState('Parent / Legal Guardian');
  const [privacyConsentAccepted, setPrivacyConsentAccepted] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const nativeApiIssue = getNativeApiConfigIssue();

  useEffect(() => {
    if (!bootstrapRequired && mode === 'bootstrap') {
      setMode('login');
    }
  }, [bootstrapRequired, mode]);

  const switchMode = (nextMode: AuthMode, keepInfo = false) => {
    setError('');
    if (!keepInfo) setInfo('');
    setMfaRequired(false);
    setMfaCode('');
    setShowPassword(false);
    setConfirmPassword('');
    setBootstrapToken('');
    if (nextMode === 'resetRequest' || nextMode === 'resetConfirm') {
      setPassword('');
    }
    setMode(nextMode);
  };

  const describeNetworkFailure = (fallback: string): string => {
    return nativeApiIssue || fallback;
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (password.trim().length < 10) {
      setError('Administrator password must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!bootstrapToken.trim()) {
      setError('Server Bootstrap Installation Token is required.');
      return;
    }
    if (nativeApiIssue) {
      setError(nativeApiIssue);
      return;
    }
    setBusy(true);
    try {
      const res = await authFetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          bootstrapToken: bootstrapToken.trim(),
          email: cleanEmail,
          full_name: fullName.trim(),
          password,
        }),
      });
      const parsed = await parseApiJson<{error?: string; sessionToken?: string; user?: AuthUser}>(res);
      if (!parsed.ok || !parsed.data) {
        setError(parsed.nonJsonError || 'Could not create administrator account.');
        return;
      }
      if (!res.ok || !parsed.data.user) {
        setError(parsed.data.error || 'Could not create administrator account.');
        return;
      }
      await setSessionTokenAsync(parsed.data.sessionToken || null);
      onAuthenticated(parsed.data.user);
    } catch {
      setError(describeNetworkFailure('Network error while configuring administrator account. Check your internet connection.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.trim().length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password.trim().toLowerCase() === cleanEmail) {
      setError('Password must not match your email address.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!ageBracket) {
      setError('Please declare your age bracket (18 or older, or Under 18 with parent/guardian consent).');
      return;
    }
    if (ageBracket === 'under_18') {
      const cleanGContact = guardianContact.trim();
      const contactOk = cleanGContact.includes('@')
        ? EMAIL_PATTERN.test(cleanGContact)
        : cleanGContact.replace(/[^0-9]/g, '').length >= 7;
      if (guardianName.trim().length < 2 || !contactOk || !guardianConsentGiven) {
        setError(
          'Learners under 18 require Parent/Guardian full name, a valid telephone number or email, and guardian consent confirmation.'
        );
        return;
      }
    }
    if (!privacyConsentAccepted) {
      setError('Please accept the EduTrust Ghana Privacy Policy and Data Protection Notice to continue.');
      return;
    }
    if (nativeApiIssue) {
      setError(nativeApiIssue);
      return;
    }
    setBusy(true);
    try {
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          full_name: cleanName,
          email: cleanEmail,
          password,
          education_level: educationLevel,
          ageBracket,
          privacyConsentAccepted,
          ...(ageBracket === 'under_18'
            ? {
                guardianConsentGiven,
                guardianName: guardianName.trim(),
                guardianContact: guardianContact.trim(),
                guardianRelationship: guardianRelationship.trim() || 'Parent/Guardian',
              }
            : {}),
        }),
      });
      const parsed = await parseApiJson<{error?: string; sessionToken?: string; user?: AuthUser}>(res);
      if (!parsed.ok || !parsed.data) {
        setError(parsed.nonJsonError || 'Could not create your account.');
        return;
      }
      if (!res.ok || !parsed.data.user) {
        setError(parsed.data.error || 'Could not create your account.');
        return;
      }
      await setSessionTokenAsync(parsed.data.sessionToken || null);
      onAuthenticated(parsed.data.user);
    } catch {
      setError(describeNetworkFailure('Unable to reach the registration server. Check your internet connection.'));
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    if (nativeApiIssue) {
      setError(nativeApiIssue);
      return;
    }
    setBusy(true);
    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          email: cleanEmail,
          password,
          mfaCode: mfaRequired ? mfaCode.trim() : undefined,
        }),
      });
      const parsed = await parseApiJson<{
        error?: string;
        mfaRequired?: boolean;
        sessionToken?: string;
        user?: AuthUser;
      }>(res);
      if (!parsed.ok || !parsed.data) {
        setError(parsed.nonJsonError || 'Sign in failed.');
        return;
      }
      const data = parsed.data;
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
      if (!res.ok || !data.user) {
        setError(data.error || 'Sign in failed.');
        return;
      }
      await setSessionTokenAsync(data.sessionToken || null);
      onAuthenticated(data.user);
    } catch {
      setError(describeNetworkFailure('Unable to reach authentication server. Check your connection.'));
    } finally {
      setBusy(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (nativeApiIssue) {
      setError(nativeApiIssue);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/password-reset-request', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: cleanEmail}),
      });
      const parsed = await parseApiJson<{error?: string; message?: string}>(res);
      if (!parsed.ok || !parsed.data) {
        setError(parsed.nonJsonError || 'Reset request failed.');
        return;
      }
      if (!res.ok) {
        setError(parsed.data.error || 'Reset request failed.');
        return;
      }
      setInfo(parsed.data.message || 'Check your email or contact an administrator for your reset code.');
      setMode('resetConfirm');
    } catch {
      setError(describeNetworkFailure('Network error while requesting password reset. Check your connection.'));
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = resetCode.replace(/[\s-]+/g, '').toUpperCase();
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!cleanCode) {
      setError('Please enter your single-use reset code.');
      return;
    }
    if (password.trim().length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (nativeApiIssue) {
      setError(nativeApiIssue);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/password-reset-confirm', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email: cleanEmail, resetCode: cleanCode, newPassword: password}),
      });
      const parsed = await parseApiJson<{error?: string; message?: string}>(res);
      if (!parsed.ok || !parsed.data) {
        setError(parsed.nonJsonError || 'Could not reset password.');
        return;
      }
      if (!res.ok) {
        setError(parsed.data.error || 'Could not reset password.');
        return;
      }
      setInfo(parsed.data.message || 'Password updated successfully. Please sign in with your new password.');
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
      setMode('login');
    } catch {
      setError(describeNetworkFailure('Network error while confirming password reset. Check your connection.'));
    } finally {
      setBusy(false);
    }
  };

  const modalTitle =
    mode === 'bootstrap'
      ? 'EduTrust Ghana · First-Time Admin Setup'
      : mode === 'register'
        ? 'EduTrust Ghana · Create Account'
        : mode === 'login'
          ? 'EduTrust Ghana · Account Sign In'
          : 'EduTrust Ghana · Password Recovery';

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
              <h3 className="font-display text-lg font-bold text-white">{modalTitle}</h3>
              <p className="text-xs text-[#E0E0E1]">
                Sign in or create a free account to save schools, alerts &amp; progress.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close account dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {nativeApiIssue && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{nativeApiIssue}</span>
            </div>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'bootstrap') && (
            <div className="grid grid-cols-2 rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#0B0B60] text-white shadow-sm'
                    : 'text-[#424248] hover:text-[#0B0B60]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#0B0B60] text-white shadow-sm'
                    : 'text-[#424248] hover:text-[#0B0B60]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {bootstrapRequired && mode !== 'bootstrap' && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D4AF37]/60 bg-[#FEF9E7] px-3 py-2 text-xs text-[#0B0B60]">
              <span>No Super Administrator is configured on this database yet.</span>
              <button
                type="button"
                onClick={() => switchMode('bootstrap')}
                className="shrink-0 font-semibold text-[#2B40B6] underline cursor-pointer"
              >
                Admin Setup
              </button>
            </div>
          )}

          {mode === 'bootstrap' && (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <p className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs leading-relaxed text-[#424248]">
                No administrator account exists yet on this server. Enter the server-side Bootstrap Installation Token and create the initial Super Administrator credentials securely (minimum 10 characters). Once created, this setup screen locks automatically.
              </p>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Bootstrap Installation Token</label>
                <input
                  required
                  type="password"
                  autoComplete="off"
                  value={bootstrapToken}
                  onChange={(e) => setBootstrapToken(e.target.value)}
                  placeholder="Enter BOOTSTRAP_ADMIN_TOKEN configured on the server"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Administrator Full Name</label>
                <input
                  required
                  type="text"
                  autoComplete="name"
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
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Password (min 10 characters)</label>
                <div className="relative mt-1">
                  <input
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 pr-10 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Confirm Password</label>
                <input
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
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
                <label className="block text-xs font-medium text-[#151515]">Email Address</label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Password</label>
                <div className="relative mt-1">
                  <input
                    required
                    autoComplete="current-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 pr-10 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              {mfaRequired && (
                <div>
                  <label className="block text-xs font-medium text-[#151515]">6-Digit Authenticator Code (MFA)</label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-sm tracking-widest text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                </div>
              )}
              {info && (
                <p className="rounded-lg border border-[#2B40B6]/30 bg-[#2B40B6]/10 p-2.5 text-xs font-medium text-[#0B0B60]">
                  {info}
                </p>
              )}
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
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
                  onClick={() => switchMode('resetRequest')}
                  className="hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('resetConfirm')}
                  className="hover:underline cursor-pointer"
                >
                  Have a reset code?
                </button>
              </div>
              <div className="border-t border-[#E0E0E1] pt-3 text-center text-xs text-[#424248]">
                New to EduTrust Ghana?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#151515]">Full Name</label>
                <input
                  required
                  type="text"
                  minLength={2}
                  maxLength={120}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Akosua Mensah"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Email Address</label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Profile Category</label>
                <select
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                >
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Password (min 10 characters)</label>
                <div className="relative mt-1">
                  <input
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 10 characters"
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 pr-10 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Confirm Password</label>
                <input
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>

              <div className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] p-3 space-y-2.5">
                <div className="text-xs font-semibold text-[#0B0B60]">
                  Age Declaration &amp; Safeguarding (Ghana Data Protection Act 843)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <label className="flex items-center gap-2 rounded-md border border-[#E0E0E1] bg-white px-2.5 py-2 cursor-pointer">
                    <input
                      type="radio"
                      name="ageBracket"
                      checked={ageBracket === '18_plus'}
                      onChange={() => setAgeBracket('18_plus')}
                    />
                    <span className="font-medium text-[#151515]">I am 18 years or older</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-md border border-[#E0E0E1] bg-white px-2.5 py-2 cursor-pointer">
                    <input
                      type="radio"
                      name="ageBracket"
                      checked={ageBracket === 'under_18'}
                      onChange={() => setAgeBracket('under_18')}
                    />
                    <span className="font-medium text-[#151515]">I am under 18 years old</span>
                  </label>
                </div>

                {ageBracket === 'under_18' && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                    <p className="font-semibold text-amber-950">
                      Parent / Legal Guardian Consent Required (Under 18)
                    </p>
                    <input
                      required
                      type="text"
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Parent / Guardian Full Name *"
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        required
                        type="text"
                        value={guardianContact}
                        onChange={(e) => setGuardianContact(e.target.value)}
                        placeholder="Guardian Phone or Email *"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={guardianRelationship}
                        onChange={(e) => setGuardianRelationship(e.target.value)}
                        placeholder="Relationship (e.g. Mother)"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-[#151515] focus:border-[#2B40B6] focus:outline-none"
                      />
                    </div>
                    <label className="flex items-start gap-2 text-[11px] leading-snug text-amber-950 cursor-pointer">
                      <input
                        required
                        type="checkbox"
                        checked={guardianConsentGiven}
                        onChange={(e) => setGuardianConsentGiven(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        My Parent or Legal Guardian has reviewed this registration and consents to creating my EduTrust Ghana learning account. *
                      </span>
                    </label>
                  </div>
                )}

                <label className="flex items-start gap-2 text-[11px] leading-snug text-[#151515] cursor-pointer pt-1">
                  <input
                    required
                    type="checkbox"
                    checked={privacyConsentAccepted}
                    onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I acknowledge the EduTrust Ghana Privacy Policy &amp; Data Protection Notice (Act 843) and consent to storing my account profile and educational progress. You may export data or withdraw consent anytime in My Space. *
                  </span>
                </label>
              </div>

              <p className="rounded-lg border border-[#E0E0E1] bg-[#F5F7FB] px-3 py-2 text-[11px] leading-snug text-[#424248]">
                Public registration creates a standard Student / User account. Staff and administrator accounts are managed exclusively by authorized administrators.
              </p>
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Creating Account...' : 'Create Account'}
              </button>
              <div className="border-t border-[#E0E0E1] pt-3 text-center text-xs text-[#424248]">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#2B40B6] hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            </form>
          )}

          {mode === 'resetRequest' && (
            <form onSubmit={handleResetRequest} className="space-y-4">
              <div className="rounded-lg border border-[#E0E0E1] bg-[#F2F2F2] p-3 text-xs leading-relaxed text-[#424248]">
                {emailResetAvailable
                  ? 'Enter your account email to receive a single-use 30-minute password reset code by email.'
                  : 'Automated SMTP email delivery is not configured on this server. Requesting recovery will guide you through safe Administrator-Assisted Recovery (or reach support on +233544660316).'}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Account Email</label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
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
                onClick={() => switchMode('login')}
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
                <label className="block text-xs font-medium text-[#151515]">Account Email</label>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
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
                  autoCapitalize="characters"
                  autoCorrect="off"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="12-character code"
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 font-mono text-sm uppercase text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">New Password (min 10 characters)</label>
                <div className="relative mt-1">
                  <input
                    required
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 pr-10 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#151515]">Confirm New Password</label>
                <input
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-sm text-[#151515] focus:border-[#2B40B6] focus:outline-none focus:ring-2 focus:ring-[#2B40B6]/20"
                />
              </div>
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-semibold text-white hover:bg-[#0B0B60] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Updating Password...' : 'Confirm New Password'}
              </button>
              <div className="flex items-center justify-between text-xs text-[#2B40B6]">
                <button
                  type="button"
                  onClick={() => switchMode('resetRequest')}
                  className="hover:underline cursor-pointer"
                >
                  Request a new code
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
