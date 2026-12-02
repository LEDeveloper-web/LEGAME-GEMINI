import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Check,
  Edit3,
  Laptop,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Tv,
  UserCheck,
} from 'lucide-react';
import { GAME_MODES } from '../../shared/modes.ts';
import { REGIONS } from '../../shared/regions.ts';
import type {
  AccountProfile,
  DeviceCategory,
  DeviceSessionInfo,
  RegionId,
} from '../../shared/types.ts';
import { WEAPONS } from '../../shared/weapons.ts';
import {
  authHeaders,
  loadOfflineStats,
  saveOfflineStats,
  setAuthToken,
  type OfflineGuestStats,
} from '../accounts/sessionStore.ts';
import { getClientDeviceName } from '../device/deviceDetector.ts';
import { FIREBASE_PROJECT_DISPLAY_NAME } from '../lib/firebase.ts';
import { syncAccountToFirestore } from '../lib/firebaseSync.ts';

interface AccountPanelProps {
  account: AccountProfile | null;
  preferredRegion: RegionId;
  deviceCategory: DeviceCategory;
  onAccountChanged: (acc: AccountProfile | null) => void;
}

interface MatchHistoryRow {
  id: number;
  mode: string;
  mapId: string;
  kills: number;
  deaths: number;
  won: boolean;
  xpEarned: number;
  createdAt: string;
}

const AVATAR_SWATCHES = ['#F59E0B', '#38BDF8', '#10B981', '#EF4444', '#A78BFA', '#EC4899'];

function DeviceIcon({ type }: { type: DeviceCategory }) {
  if (type === 'MOBILE') return <Smartphone className="w-4 h-4 text-emerald-400" />;
  if (type === 'TABLET') return <Tablet className="w-4 h-4 text-sky-400" />;
  if (type === 'OTHER') return <Tv className="w-4 h-4 text-purple-400" />;
  return <Laptop className="w-4 h-4 text-amber-400" />;
}

export const AccountPanel: React.FC<AccountPanelProps> = ({
  account,
  preferredRegion,
  deviceCategory,
  onAccountChanged,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'reset'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetMaskedEmail, setResetMaskedEmail] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [emailVerifyCode, setEmailVerifyCode] = useState('');
  const [emailVerifyBusy, setEmailVerifyBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRegion, setEditRegion] = useState<RegionId>(preferredRegion);
  const [editColor, setEditColor] = useState('#F59E0B');
  const [editMode, setEditMode] = useState('Team Deathmatch');
  const [editWeapon, setEditWeapon] = useState('VX-47 Tactical');
  const [history, setHistory] = useState<MatchHistoryRow[]>([]);
  const [sessions, setSessions] = useState<DeviceSessionInfo[]>([]);

  const [offlineStats, setOfflineStats] = useState<OfflineGuestStats>(() => loadOfflineStats());
  const [guestNameInput, setGuestNameInput] = useState(offlineStats.guestName);

  const loadAccountDetails = useCallback(async () => {
    if (!account) return;
    try {
      const res = await fetch('/device_server/api/accounts/me', {
        headers: authHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const d = await res.json();
        if (d.history) setHistory(d.history);
        if (d.sessions) setSessions(d.sessions);
      }
    } catch {
      // offline
    }
  }, [account]);

  useEffect(() => {
    if (!account) {
      setSessions([]);
      setHistory([]);
      return;
    }
    setEditName(account.displayName);
    setEditRegion(account.region);
    setEditColor(account.avatarColor);
    setEditMode(account.favoriteMode);
    setEditWeapon(account.favoriteWeapon);
    void loadAccountDetails();
  }, [account, loadAccountDetails]);

  const switchAuthTab = (tab: 'login' | 'register' | 'reset') => {
    setAuthTab(tab);
    setError(null);
    setNotice(null);
    if (tab !== 'reset') {
      setResetStep('request');
      setResetCode('');
      setResetNewPassword('');
      setResetConfirmPassword('');
    }
  };

  const handleRequestResetCode = async () => {
    setError(null);
    setNotice(null);
    const trimmed = resetIdentifier.trim();
    if (!trimmed) {
      setError('Enter your LEID or Username.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/device_server/api/auth/forgot-password/request', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'LEFPS-Client' },
        body: JSON.stringify({ identifier: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send verification code.');
      setResetMaskedEmail(data.maskedEmail || null);
      setResetStep('confirm');
      setNotice(data.message || 'Verification code sent to your registered email.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleLeidAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (authTab === 'reset') {
      if (resetStep === 'request') {
        await handleRequestResetCode();
        return;
      }
      if (!/^\d{6}$/.test(resetCode.trim())) {
        setError('Enter the 6-digit verification code from your email.');
        return;
      }
      if (resetNewPassword.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }
      if (resetNewPassword !== resetConfirmPassword) {
        setError('New Password and Confirm Password do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await fetch('/device_server/api/auth/forgot-password/confirm', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'LEFPS-Client' },
          body: JSON.stringify({
            identifier: resetIdentifier.trim(),
            code: resetCode.trim(),
            newPassword: resetNewPassword,
            confirmPassword: resetConfirmPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Password reset failed.');
        if (/^LEID-\d+$/i.test(resetIdentifier.trim())) {
          setIdentifier(resetIdentifier.trim().toUpperCase());
        }
        setPassword('');
        setResetStep('request');
        setResetCode('');
        setResetNewPassword('');
        setResetConfirmPassword('');
        setAuthTab('login');
        setNotice(data.message || 'Password updated. Sign in with your LEID or Email.');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Password reset failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (authTab === 'register' && password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setLoading(true);
    try {
      const endpoint =
        authTab === 'login'
          ? '/device_server/api/auth/login'
          : '/device_server/api/auth/register';
      const devicePayload = {
        deviceType: deviceCategory,
        deviceName: getClientDeviceName(deviceCategory),
      };
      const body =
        authTab === 'login'
          ? { identifier, password, ...devicePayload }
          : {
              username,
              displayName: username,
              email,
              password,
              confirmPassword,
              region: preferredRegion,
              ...devicePayload,
            };
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'LEFPS-Client' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      setAuthToken(data.token);
      onAccountChanged(data.account);
      if (authTab === 'register') {
        if (data.emailDelivery?.sent) {
          setVerifyingEmail(true);
          setNotice(
            'Account created! A 6-digit registration verification code was sent to your email by LEGAME.'
          );
        } else if (data.emailDelivery?.error) {
          setNotice(
            `Account created (${data.account.leid}). Verification email status: ${data.emailDelivery.error}`
          );
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/device_server/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
    }).catch(() => {});
    setAuthToken(null);
    onAccountChanged(null);
  };

  const handleSaveProfile = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/device_server/api/accounts/me', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          displayName: editName,
          region: editRegion,
          avatarColor: editColor,
          favoriteMode: editMode,
          favoriteWeapon: editWeapon,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      onAccountChanged(data.account);
      void syncAccountToFirestore(data.account, deviceCategory).catch(() => {});
      setEditing(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSendVerificationCode = async () => {
    setError(null);
    setNotice(null);
    setEmailVerifyBusy(true);
    try {
      const res = await fetch('/device_server/api/auth/email-verification/request', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send verification code.');
      setVerifyingEmail(true);
      setNotice(data.message || 'Verification code sent via Gmail SMTP.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setEmailVerifyBusy(false);
    }
  };

  const handleConfirmVerificationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!/^\d{6}$/.test(emailVerifyCode.trim())) {
      setError('Enter the 6-digit email verification code.');
      return;
    }
    setEmailVerifyBusy(true);
    try {
      const res = await fetch('/device_server/api/auth/email-verification/confirm', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ code: emailVerifyCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed.');
      if (data.account) {
        onAccountChanged(data.account);
        void syncAccountToFirestore(data.account, deviceCategory).catch(() => {});
      }
      setVerifyingEmail(false);
      setEmailVerifyCode('');
      setNotice(data.message || 'Email verified successfully.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setEmailVerifyBusy(false);
    }
  };

  const handleRenewSession = async () => {
    const res = await fetch('/device_server/api/sessions/renew', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
      setNotice('Current cross-device session renewed for 14 days.');
    }
  };

  const handleRevokeSession = async (sessionId: number) => {
    const res = await fetch(`/device_server/api/sessions/${sessionId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.revokedCurrent) {
        await handleLogout();
      } else {
        setSessions(d.sessions || []);
      }
    }
  };

  const handleRevokeOthers = async () => {
    const res = await fetch('/device_server/api/sessions/revoke-others', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(),
    });
    if (res.ok) {
      const d = await res.json();
      setSessions(d.sessions || []);
      setNotice('Signed out all other device sessions.');
    }
  };

  const handleSaveGuestName = () => {
    const next = {
      ...offlineStats,
      guestName: guestNameInput.trim().slice(0, 20) || 'LEFPS-Guest',
    };
    saveOfflineStats(next);
    setOfflineStats(next);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Unified Cross-Device LEID Account Column */}
      <div className="lg:col-span-7 rounded-xl bg-[#121722] border border-white/10 p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display font-bold text-xl text-white">LEFPS Account &amp; LEID Sync</h2>
            <p className="text-xs text-slate-400">
              One unified LEID across Mobile, Tablet, and Laptop · Firebase Firestore: {FIREBASE_PROJECT_DISPLAY_NAME}
            </p>
          </div>
          {account && (
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          )}
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/40 text-xs text-red-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        {!account ? (
          <div className="space-y-4">

            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10 w-fit">
              <button
                type="button"
                onClick={() => switchAuthTab('login')}
                className={`px-3 py-1.5 rounded text-xs font-semibold ${
                  authTab === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => switchAuthTab('register')}
                className={`px-3 py-1.5 rounded text-xs font-semibold ${
                  authTab === 'register' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => switchAuthTab('reset')}
                className={`px-3 py-1.5 rounded text-xs font-semibold ${
                  authTab === 'reset' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Forgot Password
              </button>
            </div>

            <form onSubmit={handleLeidAuth} className="space-y-3">
              {authTab === 'reset' ? (
                resetStep === 'request' ? (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      LEID or Username
                    </label>
                    <input
                      type="text"
                      required
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      placeholder="LEID-000001 or alpha_viper"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      We will send a 6-digit verification code to the email registered to this account.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/10 text-xs">
                      <span className="text-slate-300">
                        Account: <span className="text-amber-400 font-semibold">{resetIdentifier}</span>
                        {resetMaskedEmail && (
                          <span className="text-slate-400"> · {resetMaskedEmail}</span>
                        )}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleRequestResetCode}
                          className="text-sky-400 hover:text-sky-300 font-medium"
                        >
                          Resend Code
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetStep('request');
                            setResetCode('');
                          }}
                          className="text-slate-400 hover:text-white"
                        >
                          Change Account
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Email Verification Code (6 digits)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm font-mono-num tracking-[0.25em] text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">New Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={resetNewPassword}
                          onChange={(e) => setResetNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Confirm New Password</label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  </div>
                )
              ) : authTab === 'login' ? (
                <>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      LEID or Email
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="LEID-000001 or operator@example.com"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs text-slate-400">Password</label>
                      <button
                        type="button"
                        onClick={() => switchAuthTab('reset')}
                        className="text-[11px] text-amber-400 hover:text-amber-300 font-medium"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Username</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="alpha_viper"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operator@example.com"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Confirm Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                {loading
                  ? 'Processing...'
                  : authTab === 'login'
                  ? 'Sign In'
                  : authTab === 'register'
                  ? 'Register & Assign LEID'
                  : resetStep === 'request'
                  ? 'Send Email Verification Code'
                  : 'Verify Code & Reset Password'}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Profile Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="w-14 h-14 rounded-xl flex items-center justify-center font-display font-bold text-xl text-slate-950"
                  style={{ backgroundColor: account.avatarColor }}
                >
                  {account.avatarInitials}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display font-bold text-xl text-white">{account.displayName}</h3>
                    {account.verified && <ShieldCheck className="w-4 h-4 text-emerald-400" />}
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-amber-400 font-semibold">{account.leid}</span>
                    <span aria-hidden="true">·</span>
                    <span>@{account.username}</span>
                    <span aria-hidden="true">·</span>
                    <span>{account.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>Joined {new Date(account.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!account.verified && (
                  <button
                    type="button"
                    onClick={() => setVerifyingEmail((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-medium flex items-center gap-1"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{verifyingEmail ? 'Hide Verify' : 'Verify Email'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{editing ? 'Cancel' : 'Edit Profile'}</span>
                </button>
              </div>
            </div>

            {!account.verified && verifyingEmail && (
              <form
                onSubmit={handleConfirmVerificationCode}
                className="p-4 rounded-lg bg-[#0B0E14] border border-emerald-500/30 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-emerald-300">
                      Verify Email Address{account.email ? ` (${account.email})` : ''}
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Enter the 6-digit verification code sent by LEGAME via Gmail SMTP.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={emailVerifyBusy}
                    onClick={handleSendVerificationCode}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-sky-300"
                  >
                    {emailVerifyBusy ? 'Sending...' : 'Send Code'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={emailVerifyCode}
                    onChange={(e) => setEmailVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-sm font-mono-num tracking-[0.25em] text-white focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={emailVerifyBusy}
                    className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold"
                  >
                    Confirm Code
                  </button>
                </div>
              </form>
            )}

            {editing && (
              <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Display Name</label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Continent Region</label>
                    <select
                      value={editRegion}
                      onChange={(e) => setEditRegion(e.target.value as RegionId)}
                      className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-sm text-white"
                    >
                      {REGIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Favorite Mode</label>
                    <select
                      value={editMode}
                      onChange={(e) => setEditMode(e.target.value)}
                      className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-sm text-white"
                    >
                      {GAME_MODES.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Favorite Weapon</label>
                    <select
                      value={editWeapon}
                      onChange={(e) => setEditWeapon(e.target.value)}
                      className="w-full px-3 py-1.5 rounded bg-slate-900 border border-white/15 text-sm text-white"
                    >
                      {WEAPONS.map((w) => (
                        <option key={w.id} value={w.name}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Badge Color:</span>
                    {AVATAR_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditColor(c)}
                        className={`w-6 h-6 rounded-full border-2 ${
                          editColor === c ? 'border-white' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            )}

            {/* Career Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Level', value: account.level },
                { label: 'Total XP', value: account.xp.toLocaleString() },
                { label: 'Matches', value: account.totalMatches },
                { label: 'Wins / Losses', value: `${account.wins} / ${account.losses}` },
                { label: 'Kills', value: account.kills },
                { label: 'Deaths', value: account.deaths },
                {
                  label: 'K/D Ratio',
                  value:
                    account.deaths > 0
                      ? (account.kills / account.deaths).toFixed(2)
                      : account.kills.toFixed(2),
                },
                {
                  label: 'Win Rate',
                  value:
                    account.totalMatches > 0
                      ? `${Math.round((account.wins / account.totalMatches) * 100)}%`
                      : '0%',
                },
              ].map((stat) => (
                <div key={stat.label} className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                  <div className="text-[11px] text-slate-400">{stat.label}</div>
                  <div className="text-lg font-display font-bold font-mono-num text-white mt-0.5">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Active Devices & Cross-Device Sessions */}
            <div className="rounded-lg bg-[#0B0E14] border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-white">
                    Active Devices ({account.leid})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Manage active sessions across Mobile, Tablet, and Laptop
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRenewSession}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Renew</span>
                  </button>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      onClick={handleRevokeOthers}
                      className="px-2.5 py-1 rounded bg-red-950/60 border border-red-500/30 text-[11px] text-red-300"
                    >
                      Sign Out Others
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {sessions.length === 0 && (
                  <div className="text-[11px] text-slate-500">No active device sessions recorded.</div>
                )}
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-3 py-2 rounded bg-[#121722] border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <DeviceIcon type={s.deviceType} />
                      <div>
                        <div className="font-medium text-white">
                          {s.deviceName}
                          {s.isCurrent && (
                            <span className="ml-1.5 text-[10px] text-amber-400 font-semibold">
                              (This Device)
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {s.deviceType} ·{' '}
                          <span className={s.online ? 'text-emerald-400' : 'text-slate-500'}>
                            {s.online ? 'Online' : 'Offline'}
                          </span>{' '}
                          · Last active {new Date(s.lastSeenAt).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(s.id)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-red-600/30 text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Validated Matches */}
            {history.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-300 mb-2">
                  Recent Validated Online Matches
                </h4>
                <div className="max-h-32 overflow-y-auto tactical-scroll space-y-1">
                  {history.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between px-3 py-1.5 rounded bg-[#0B0E14] text-xs"
                    >
                      <span className={m.won ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                        {m.won ? 'WIN' : 'LOSS'}
                      </span>
                      <span className="text-slate-300">{m.mode}</span>
                      <span className="font-mono-num text-slate-400">
                        {m.kills}K / {m.deaths}D
                      </span>
                      <span className="font-mono-num text-amber-400">+{m.xpEarned} XP</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Offline Guest Profile Column */}
      <div className="lg:col-span-5 rounded-xl bg-[#121722] border border-white/10 p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2 border-b border-white/10 pb-3 mb-4">
            <Award className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="font-display font-bold text-lg text-white">Offline Local Profile</h2>
              <p className="text-xs text-slate-400">
                Works without internet · Separate from Online LEID stats
              </p>
            </div>
          </div>

          <div className="mb-4">
            <label className="block text-xs text-slate-400 mb-1">Local Operator Callsign</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={guestNameInput}
                onChange={(e) => setGuestNameInput(e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-white/15 text-sm text-white"
              />
              <button
                type="button"
                onClick={handleSaveGuestName}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
              >
                Save
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Offline Level', value: offlineStats.level },
              { label: 'Offline XP', value: offlineStats.xp },
              { label: 'Bot Matches', value: offlineStats.matchesPlayed },
              { label: 'Wins', value: offlineStats.wins },
              { label: 'Bot Kills', value: offlineStats.kills },
              { label: 'Headshots', value: offlineStats.headshots },
              { label: 'Deaths', value: offlineStats.deaths },
              { label: 'Best Zombie Wave', value: offlineStats.bestWave },
            ].map((s) => (
              <div key={s.label} className="p-3 rounded-lg bg-[#0B0E14] border border-white/10">
                <div className="text-[11px] text-slate-400">{s.label}</div>
                <div className="text-base font-display font-bold font-mono-num text-sky-300 mt-0.5">
                  {s.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] text-slate-500 mt-4">
          Offline bot matches, Training drills, and local Wi-Fi/Hotspot LAN games work even without internet or Firebase access.
        </p>
      </div>
    </div>
  );
};
