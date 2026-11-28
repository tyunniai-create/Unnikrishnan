import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  AlertCircle,
  Search,
} from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AppBranding, UserProfile, VerificationResult } from '../types/client';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile, branding: AppBranding) => void;
  initialVerifyHash?: string | null;
}

interface AuthStatusResponse {
  requiresFirstRunBootstrap: boolean;
  companyName: string;
  companySubtitle: string;
}

interface LoginResponse {
  token?: string;
  user?: UserProfile;
  requiresTotpSetup?: boolean;
  requiresTotpVerify?: boolean;
  challengeToken?: string;
  manualSecret?: string;
  qrDataUrl?: string;
  email?: string;
}

export function AuthScreen({ onAuthenticated, initialVerifyHash }: AuthScreenProps) {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [mode, setMode] = useState<'LOGIN' | 'BOOTSTRAP' | 'TOTP_SETUP' | 'TOTP_VERIFY'>('LOGIN');

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [totpQr, setTotpQr] = useState('');
  const [totpManualSecret, setTotpManualSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Public Document Authenticity Verifier
  const [showVerifier, setShowVerifier] = useState(Boolean(initialVerifyHash));
  const [verifyHash, setVerifyHash] = useState(initialVerifyHash || '');
  const [verifyResult, setVerifyResult] = useState<VerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<AuthStatusResponse>('/api/auth/status')
      .then((res) => {
        if (!active) return;
        setStatus(res);
        if (res.requiresFirstRunBootstrap) {
          setMode('BOOTSTRAP');
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to reach estimation server.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (initialVerifyHash) {
      handleVerifyHash(initialVerifyHash);
    }
  }, [initialVerifyHash]);

  async function completeSession(token: string) {
    setAuthToken(token);
    const me = await apiRequest<{ user: UserProfile; branding: AppBranding }>('/api/auth/me', {
      tokenOverride: token,
    });
    onAuthenticated(me.user, me.branding);
  }

  async function handleBootstrapSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>(
        '/api/auth/bootstrap-admin',
        {
          method: 'POST',
          body: { fullName, email, password },
        }
      );
      await completeSession(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      if (res.requiresTotpSetup && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setTotpQr(res.qrDataUrl || '');
        setTotpManualSecret(res.manualSecret || '');
        setMode('TOTP_SETUP');
        return;
      }
      if (res.requiresTotpVerify && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setMode('TOTP_VERIFY');
        return;
      }
      if (res.token) {
        await completeSession(res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTotpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/totp/verify', {
        method: 'POST',
        body: { challengeToken, code: totpCode },
      });
      await completeSession(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : '2FA verification failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      await completeSession(idToken);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In was cancelled or blocked by the browser.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyHash(hashOverride?: string) {
    const target = (hashOverride ?? verifyHash).trim();
    if (!target) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await apiRequest<VerificationResult>(
        `/api/verify/${encodeURIComponent(target)}`
      );
      setVerifyResult(res);
    } catch (err) {
      setVerifyResult({
        verified: false,
        message: err instanceof Error ? err.message : 'Verification failed.',
      });
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Marine Navy Specification Column */}
      <div className="lg:w-[44%] bg-slate-900 text-slate-100 px-6 py-6 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="bg-white rounded-md px-3.5 py-2.5 shadow-sm inline-flex items-center mb-4 lg:mb-6">
            <img
              src="/assets/aistudio/SERVEGAS_LOGO_36ad392b.jpg"
              alt="SERVEGAS"
              className="h-7 lg:h-8 w-auto object-contain"
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-amber-400 tracking-wide mb-2 lg:mb-4">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Offshore Breathing Air Engineering & Commercial Platform</span>
          </div>
          <h1 className="text-2xl lg:text-4xl font-bold text-white tracking-tight leading-tight mb-2 lg:mb-4">
            {status?.companyName || 'SERVEGAS'}
          </h1>
          <p className="text-slate-300 text-xs lg:text-sm leading-relaxed max-w-md mb-4 lg:mb-10">
            {status?.companySubtitle ||
              'Breathing Air Cascade System – Saudi Aramco Specification'}
          </p>

          <div className="hidden lg:block space-y-5 border-t border-slate-800 pt-8">
            <div>
              <h2 className="text-sm font-semibold text-white mb-1">
                Server-Authoritative Engineering & Pricing
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed max-w-md">
                All Saudi Aramco air demand calculations, cylinder counts, manifold sizing,
                unit landed costs, and mark-up structures execute exclusively on the server.
              </p>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white mb-1">
                Role-Scoped Confidentiality & Audit Trail
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed max-w-md">
                Sales engineers generate branded customer PDFs without exposure to cost or
                margin structures. Mandatory TOTP 2FA and immutable audit logging govern
                every pricing and approval action.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 lg:mt-10 pt-4 lg:pt-6 border-t border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-400">
          <span>Saudi Aramco Offshore Compliance</span>
          <button
            type="button"
            onClick={() => setShowVerifier((v) => !v)}
            className="text-amber-400 hover:text-amber-300 font-medium underline underline-offset-4 whitespace-nowrap"
          >
            {showVerifier ? 'Back to Sign In' : 'Verify PDF Authenticity'}
          </button>
        </div>
      </div>

      {/* Right Authentication / Verification Workspace */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
          {showVerifier ? (
            <div>
              <h2 className="text-xl font-semibold text-slate-900 mb-1">
                Verify Quotation Authenticity
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Enter the SHA-256 hash printed in the PDF footer or scanned from the document QR code.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleVerifyHash();
                }}
                className="space-y-4"
              >
                <div>
                  <label
                    htmlFor="verify-hash-input"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Document Verification Hash
                  </label>
                  <input
                    id="verify-hash-input"
                    type="text"
                    value={verifyHash}
                    onChange={(e) => setVerifyHash(e.target.value)}
                    placeholder="Paste SHA-256 document hash..."
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Search className="w-4 h-4" />
                  <span>{verifying ? 'Verifying...' : 'Verify Document'}</span>
                </button>
              </form>

              {verifyResult && (
                <div
                  className={`mt-6 p-4 rounded-md border text-sm ${
                    verifyResult.verified
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {verifyResult.verified ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Authentic Quotation Verified</span>
                      </div>
                      <p className="text-xs text-slate-700">
                        {verifyResult.companyName} · {verifyResult.quoteNumber} (Rev{' '}
                        {verifyResult.revision})
                      </p>
                      <p className="text-xs text-slate-700">
                        Client: {verifyResult.clientName} · Vessel: {verifyResult.rigVesselName}
                      </p>
                      <p className="text-xs text-slate-600">
                        Document: {verifyResult.docType} · Status: {verifyResult.status}
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>{verifyResult.message}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : loadingStatus ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading workspace authentication...
            </div>
          ) : mode === 'BOOTSTRAP' ? (
            <div>
              <h2 className="text-xl font-semibold text-slate-900 mb-1">
                First-Run Super Admin Setup
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Claim the initial Super Admin account to configure users, price master, and
                engineering rules. This one-time setup locks automatically once completed.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleBootstrapSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="bootstrap-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="bootstrap-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Tariq Al-Rashid"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bootstrap-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Corporate Email
                  </label>
                  <input
                    id="bootstrap-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@servegas.com"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bootstrap-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Strong Password
                  </label>
                  <input
                    id="bootstrap-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 10 chars, upper, lower, digit, symbol"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Must contain ≥10 characters, uppercase, lowercase, number, and symbol.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  <span>{submitting ? 'Creating Admin...' : 'Initialize Super Admin'}</span>
                </button>
              </form>

              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="flex-1 h-px bg-slate-200" />
                <span>or</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-medium rounded-md transition-colors disabled:opacity-60"
              >
                Continue with Google Sign-In
              </button>
            </div>
          ) : mode === 'TOTP_SETUP' || mode === 'TOTP_VERIFY' ? (
            <div>
              <div className="flex items-center gap-2 text-amber-700 text-xs font-semibold mb-2">
                <KeyRound className="w-4 h-4" />
                <span>Mandatory Two-Factor Authentication</span>
              </div>
              <h2 className="text-xl font-semibold text-slate-900 mb-1">
                {mode === 'TOTP_SETUP'
                  ? 'Enroll Authenticator App (2FA)'
                  : 'Enter 6-Digit Authenticator Code'}
              </h2>
              <p className="text-sm text-slate-600 mb-5">
                {mode === 'TOTP_SETUP'
                  ? 'Scan this QR code with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code to activate 2FA.'
                  : 'Admin and Pricing Manager accounts require a valid TOTP code from your authenticator app.'}
              </p>

              {mode === 'TOTP_SETUP' && totpQr && (
                <div className="mb-5 p-4 bg-slate-50 border border-slate-200 rounded-md flex flex-col items-center">
                  <img
                    src={totpQr}
                    alt="TOTP 2FA QR Code"
                    className="w-44 h-44 border border-slate-200 bg-white p-1"
                  />
                  <div className="mt-3 text-center">
                    <div className="text-xs text-slate-500">Manual Setup Key</div>
                    <code className="text-xs font-mono text-slate-900 select-all">
                      {totpManualSecret}
                    </code>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleTotpSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="totp-code"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="totp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    required
                    className="w-full px-3 py-2.5 text-center text-lg font-mono tracking-widest border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting || totpCode.length !== 6}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Verifying...' : 'Verify & Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setTotpCode('');
                    setError(null);
                  }}
                  className="w-full py-2 text-xs text-slate-600 hover:text-slate-900"
                >
                  Cancel and return to Sign In
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-semibold text-slate-900 mb-1">
                Sign In to Estimation Portal
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Enter your corporate credentials to access projects and quotations.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-md transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="flex-1 h-px bg-slate-200" />
                <span>or</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-medium rounded-md transition-colors disabled:opacity-60"
              >
                Sign In with Google
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
