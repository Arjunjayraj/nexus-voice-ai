import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Store,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase.ts';

const AUTH_THUMBNAIL = '/src/assets/images/auth_hotel_counter_1797428378344.jpg';

interface AuthGateProps {
  pendingVerificationEmail?: string | null;
  onVerificationRefresh?: () => Promise<boolean>;
}

type AuthTab = 'signin' | 'register';

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Enable Email/Password under Authentication → Sign-in method, or use Continue with Google.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }

  const msg = err instanceof Error ? err.message : 'Unable to complete authentication.';
  return msg.replace(/^Firebase:\s*/i, '');
}

export function AuthGate({
  pendingVerificationEmail,
  onVerificationRefresh,
}: AuthGateProps) {
  const [tab, setTab] = useState<AuthTab>('signin');
  const [resetMode, setResetMode] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    try {
      if (resetMode) {
        await sendPasswordResetEmail(auth, cleanEmail);
        setNotice(`Password reset link sent to ${cleanEmail}. Check your inbox.`);
        setResetMode(false);
        return;
      }

      if (tab === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        if (ownerName.trim()) {
          await updateProfile(cred.user, { displayName: ownerName.trim() });
        }
        await sendEmailVerification(cred.user);
        setNotice(`Verification link sent to ${cleanEmail}. Please verify your email to continue.`);
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user).catch(() => {});
        }
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setNotice(`Verification link resent to ${auth.currentUser.email}. Check your inbox or spam folder.`);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResending(false);
    }
  };

  const handleCheckVerified = async () => {
    setCheckingVerify(true);
    setError(null);
    setNotice(null);
    try {
      if (onVerificationRefresh) {
        const verified = await onVerificationRefresh();
        if (!verified) {
          setError('Email is not verified yet. Click the verification link in your inbox, then check again.');
        }
      } else if (auth.currentUser) {
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
        if (!auth.currentUser.emailVerified) {
          setError('Email is not verified yet. Click the verification link in your inbox, then check again.');
        }
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleSignOutPending = async () => {
    setError(null);
    setNotice(null);
    await signOut(auth).catch(() => {});
  };

  if (pendingVerificationEmail) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#241D1A] flex flex-col justify-center px-4 py-10">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-[#E4DDD0] bg-white p-7 shadow-sm">
          <div className="flex items-center gap-3.5 border-b border-[#E4DDD0] pb-5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#C5D5CD] bg-[#EDF3F0] text-[#2D4A3E]">
              <Mail className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold tracking-tight text-[#241D1A]">
                Verify Your Email
              </h1>
              <p className="mt-0.5 text-xs text-[#665B52] truncate">
                {pendingVerificationEmail}
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-[#4C423B]">
              We sent an email verification link to{' '}
              <span className="font-semibold text-[#241D1A]">{pendingVerificationEmail}</span>.
              Please verify your inbox before accessing your store ledger and Firestore database.
            </p>

            {notice && (
              <div className="flex items-start gap-2 rounded-lg border border-[#C5D5CD] bg-[#EDF3F0] px-3.5 py-2.5 text-xs text-[#2D4A3E]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3.5 py-2.5 text-xs text-[#A74A29]">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={checkingVerify}
              onClick={() => void handleCheckVerified()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D96B43] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C25A34] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${checkingVerify ? 'animate-spin' : ''}`} />
              {checkingVerify ? 'Checking Verification...' : "I've Verified My Email"}
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendVerification()}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[#C5D5CD] bg-[#FAF8F5] px-3 py-2 text-xs font-medium text-[#2D4A3E] transition-colors hover:bg-[#EDF3F0] disabled:opacity-50"
              >
                {resending ? 'Sending...' : 'Resend Link'}
              </button>

              <button
                type="button"
                onClick={() => void handleSignOutPending()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D5CBB9] bg-white px-3 py-2 text-xs font-medium text-[#4C423B] transition-colors hover:bg-[#F1ECE1]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Switch Account
              </button>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2 border-t border-[#E4DDD0] pt-4 text-xs text-[#665B52]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#2D4A3E]" />
            <span>Email verification is enforced by Firestore security rules</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#241D1A] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md rounded-2xl border border-[#E4DDD0] bg-white p-7 shadow-sm">
        {/* Compact Store Preview Header */}
        <div className="flex items-center gap-4 border-b border-[#E4DDD0] pb-5">
          <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E4DDD0] bg-[#F1ECE1]">
            {!imgFailed ? (
              <img
                src={AUTH_THUMBNAIL}
                alt="Store billing counter"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#2D4A3E]">
                <Store className="h-6 w-6" />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#241D1A]">
              nexus Voice AI
            </h1>
            <p className="mt-0.5 text-xs text-[#665B52]">
              Multilingual Indian Voice Operations · 12+ Languages
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {!resetMode && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 rounded-lg border border-[#E4DDD0] bg-[#F1ECE1] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => {
                  setTab('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'signin'
                    ? 'bg-white text-[#241D1A] shadow-xs'
                    : 'text-[#665B52] hover:text-[#241D1A]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'register'}
                onClick={() => {
                  setTab('register');
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                  tab === 'register'
                    ? 'bg-white text-[#241D1A] shadow-xs'
                    : 'text-[#665B52] hover:text-[#241D1A]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          <div>
            <h2 className="text-base font-semibold text-[#241D1A]">
              {resetMode
                ? 'Reset Account Password'
                : tab === 'register'
                  ? 'Register & Verify Store Account'
                  : 'Sign in to your Store Console'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#665B52]">
              {resetMode
                ? 'Enter your registered email to receive a Firebase password reset link.'
                : tab === 'register'
                  ? 'Create an email/password account. We will send a verification link before opening your store workspace.'
                  : 'Access counter billing, inventory stock, and customer khata synced in Cloud Firestore.'}
            </p>
          </div>

          {notice && (
            <div className="flex items-start gap-2 rounded-lg border border-[#C5D5CD] bg-[#EDF3F0] px-3 py-2.5 text-xs text-[#2D4A3E]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] px-3 py-2.5 text-xs text-[#A74A29]">
              {error}
            </p>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {!resetMode && tab === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[#4C423B] mb-1">
                  Owner / Manager Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Arjun Rao"
                  className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#4C423B] mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@darshinihotel.in"
                className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
              />
            </div>

            {!resetMode && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-[#4C423B]">
                    Password
                  </label>
                  {tab === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetMode(true);
                        setError(null);
                        setNotice(null);
                      }}
                      className="text-[11px] font-medium text-[#2D4A3E] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="min-h-[40px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] pl-3 pr-10 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#665B52] hover:text-[#241D1A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center rounded-lg bg-[#D96B43] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C25A34] disabled:opacity-50"
            >
              {submitting
                ? 'Please wait...'
                : resetMode
                  ? 'Send Password Reset Email'
                  : tab === 'register'
                    ? 'Create Account & Send Verification'
                    : 'Sign In with Email'}
            </button>

            {resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setError(null);
                }}
                className="w-full text-center text-xs font-medium text-[#2D4A3E] hover:underline"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[#E4DDD0]" />
            <span className="mx-3 shrink-0 text-[11px] font-medium text-[#8E8276]">or</span>
            <div className="flex-grow border-t border-[#E4DDD0]" />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleSignIn()}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded-lg border border-[#2D4A3E] bg-[#EDF3F0]/60 px-4 py-2.5 text-sm font-semibold text-[#2D4A3E] transition-colors hover:bg-[#EDF3F0] disabled:opacity-50"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1H12.18v3.73h5.27c-.23 1.46-.95 2.7-2.03 3.53v2.93h3.28c1.92-1.77 3.03-4.38 3.03-7.5 0-.72-.06-1.42-.18-2.09z"
              />
              <path
                fill="currentColor"
                opacity="0.85"
                d="M12.18 22c2.75 0 5.06-.91 6.75-2.46l-3.28-2.93c-.91.61-2.08.97-3.47.97-2.66 0-4.91-1.8-5.72-4.22H3.07v3.02C4.75 19.72 8.21 22 12.18 22z"
              />
              <path
                fill="currentColor"
                opacity="0.7"
                d="M6.46 13.36A6.04 6.04 0 0 1 6.14 11.5c0-.65.11-1.27.32-1.86V6.62H3.07A9.96 9.96 0 0 0 2 11.5c0 1.61.39 3.13 1.07 4.48l3.39-2.62z"
              />
              <path
                fill="currentColor"
                opacity="0.9"
                d="M12.18 5.42c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.23 2.38 14.92 1.5 12.18 1.5 8.21 1.5 4.75 3.78 3.07 7.12l3.39 2.62c.81-2.42 3.06-4.32 5.72-4.32z"
              />
            </svg>
            Continue with Google
          </button>
        </div>

        <div className="mt-6 flex items-center gap-2 border-t border-[#E4DDD0] pt-4 text-xs text-[#665B52]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#2D4A3E]" />
          <span>Verified Firebase Auth &amp; per-owner Firestore isolation</span>
        </div>
      </div>
    </div>
  );
}
