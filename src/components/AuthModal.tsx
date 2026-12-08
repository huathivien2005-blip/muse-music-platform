import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { User } from '../types';
import {
  claimAdminAccess,
  loginAccount,
  loginAdminAccess,
  loginWithGoogle,
  registerAccount,
} from '../services/api';

interface AuthModalProps {
  isOpen: boolean;
  adminClaimed?: boolean;
  hasEnvAdminPasscode?: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
}

type AuthTab = 'login' | 'register' | 'admin';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  adminClaimed = false,
  hasEnvAdminPasscode = false,
  onClose,
  onSuccess,
}) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Login fields: Tên tài khoản + Tên hiển thị + Mật khẩu đăng nhập
  const [loginUsername, setLoginUsername] = useState('');
  const [loginDisplayName, setLoginDisplayName] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [role, setRole] = useState<'listener' | 'artist'>('listener');
  const [artistBio, setArtistBio] = useState('');

  // Admin passcode fallback fields
  const [showAdminPasscodeForm, setShowAdminPasscodeForm] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminDisplayName, setAdminDisplayName] = useState('Quản trị viên MUSE');
  const [adminPasscode, setAdminPasscode] = useState('');

  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  const [showAdminPw, setShowAdminPw] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setInfoMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const { user } = await loginWithGoogle();
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập bằng Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const { user } = await loginAccount({
        username: loginUsername,
        displayName: loginDisplayName,
        password: loginPassword,
      });
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const { user } = await registerAccount({
        username,
        displayName,
        password: regPassword,
        role,
        artistBio: role === 'artist' ? artistBio : undefined,
      });
      onSuccess(user);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Đăng ký thất bại.';
      if (msg.startsWith('Đã tạo tài khoản!')) {
        setInfoMessage(msg);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdminPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const { user } = adminClaimed
        ? await loginAdminAccess({ passcode: adminPasscode })
        : await claimAdminAccess({
            email: adminEmail,
            displayName: adminDisplayName,
            passcode: adminPasscode,
          });
      onSuccess(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập quản trị viên.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1B3D]/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Tài khoản MUSE"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[32px] p-7 neu-extruded"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="neu-btn absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-2xl text-[#645378] hover:text-[#2D1B3D]"
          aria-label="Đóng cửa sổ tài khoản"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="font-display text-xl font-extrabold tracking-tight text-[#2D1B3D]">
          Tài khoản MUSE
        </h2>
        <p className="mt-1 text-xs text-[#645378]">
          Lưu trữ hồ sơ tài khoản, đồng bộ bài hát, playlist và thống kê trên toàn bộ nền tảng.
        </p>

        {/* Segmented Tab Switcher */}
        <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-2xl p-1.5 neu-inset">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
              setInfoMessage(null);
            }}
            className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-300 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
              tab === 'login'
                ? 'neu-extruded-sm text-[#6D28D9]'
                : 'text-[#645378] hover:text-[#2D1B3D]'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
              setInfoMessage(null);
            }}
            className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-300 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
              tab === 'register'
                ? 'neu-extruded-sm text-[#6D28D9]'
                : 'text-[#645378] hover:text-[#2D1B3D]'
            }`}
          >
            Đăng ký
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('admin');
              setError(null);
              setInfoMessage(null);
            }}
            className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-300 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
              tab === 'admin'
                ? 'neu-extruded-sm text-[#6D28D9]'
                : 'text-[#645378] hover:text-[#2D1B3D]'
            }`}
          >
            Quản trị viên
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-700 neu-inset">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mt-4 rounded-2xl px-4 py-3 text-xs font-semibold text-[#6D28D9] neu-inset">
            {infoMessage}
          </div>
        )}

        {tab === 'login' && (
          <div className="mt-5 space-y-4">
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-username" className="block text-xs font-semibold text-[#2D1B3D]">
                  Tên tài khoản *
                </label>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="vd: minhkhoi"
                  className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
                />
              </div>

              <div>
                <label htmlFor="login-display" className="block text-xs font-semibold text-[#2D1B3D]">
                  Tên người dùng *
                </label>
                <input
                  id="login-display"
                  name="displayName"
                  type="text"
                  required
                  value={loginDisplayName}
                  onChange={(e) => setLoginDisplayName(e.target.value)}
                  placeholder="vd: Minh Khôi"
                  className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
                />
              </div>

              <div>
                <label htmlFor="login-pw" className="block text-xs font-semibold text-[#2D1B3D]">
                  Mật khẩu đăng nhập *
                </label>
                <div className="relative mt-2">
                  <input
                    id="login-pw"
                    name="password"
                    type={showLoginPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Nhập mật khẩu của bạn"
                    className="neu-input h-11 w-full rounded-2xl pr-11 pl-4 text-sm text-[#2D1B3D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((v) => !v)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-[#645378] hover:text-[#2D1B3D]"
                    aria-label={showLoginPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="neu-btn-primary h-12 w-full rounded-2xl text-sm font-bold text-white disabled:opacity-60"
              >
                {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
              </button>
            </form>

            <div className="flex items-center gap-3">
              <div className="neu-divider flex-1" />
              <span className="text-[11px] font-medium text-[#645378]">hoặc</span>
              <div className="neu-divider flex-1" />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="neu-btn flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl px-4 text-sm font-bold text-[#2D1B3D] disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.19-2.08H12z"
                />
                <path
                  fill="#34A853"
                  d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A9.99 9.99 0 0 0 12 22z"
                />
                <path
                  fill="#FBBC05"
                  d="M6.3 13.74A5.99 5.99 0 0 1 5.98 12c0-.61.11-1.2.32-1.74V7.62H2.89A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.09 4.38l3.21-2.64z"
                />
                <path
                  fill="#4285F4"
                  d="M12 6.06c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.74 2 12 2A9.99 9.99 0 0 0 2.89 7.62l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2z"
                />
              </svg>
              <span>Đăng nhập bằng Google</span>
            </button>
          </div>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('listener')}
                className={`rounded-2xl p-3 text-left transition-all duration-300 ${
                  role === 'listener'
                    ? 'neu-inset text-[#6D28D9]'
                    : 'neu-extruded-sm text-[#645378]'
                }`}
              >
                <p className="text-xs font-bold">Thành viên</p>
                <p className="mt-0.5 text-[11px] text-[#645378]">Nghe, đăng nhạc & playlist</p>
              </button>
              <button
                type="button"
                onClick={() => setRole('artist')}
                className={`rounded-2xl p-3 text-left transition-all duration-300 ${
                  role === 'artist'
                    ? 'neu-inset text-[#6D28D9]'
                    : 'neu-extruded-sm text-[#645378]'
                }`}
              >
                <p className="text-xs font-bold">Nghệ sĩ độc lập</p>
                <p className="mt-0.5 text-[11px] text-[#645378]">Tạo hồ sơ nghệ sĩ & đăng nhạc</p>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-username" className="block text-xs font-semibold text-[#2D1B3D]">
                  Tên tài khoản *
                </label>
                <input
                  id="reg-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="vd: minhkhoi"
                  className="neu-input mt-1.5 h-11 w-full rounded-2xl px-3.5 text-sm text-[#2D1B3D]"
                />
              </div>
              <div>
                <label htmlFor="reg-display" className="block text-xs font-semibold text-[#2D1B3D]">
                  {role === 'artist' ? 'Tên người dùng / Nghệ danh *' : 'Tên người dùng *'}
                </label>
                <input
                  id="reg-display"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={role === 'artist' ? 'vd: Ban nhạc Mây' : 'vd: Minh Khôi'}
                  className="neu-input mt-1.5 h-11 w-full rounded-2xl px-3.5 text-sm text-[#2D1B3D]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-pw" className="block text-xs font-semibold text-[#2D1B3D]">
                Mật khẩu đăng nhập * (tối thiểu 6 ký tự)
              </label>
              <div className="relative mt-1.5">
                <input
                  id="reg-pw"
                  name="password"
                  type={showRegPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Tạo mật khẩu an toàn"
                  className="neu-input h-11 w-full rounded-2xl pr-11 pl-3.5 text-sm text-[#2D1B3D]"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPw((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-[#645378] hover:text-[#2D1B3D]"
                  aria-label={showRegPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showRegPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {role === 'artist' && (
              <div>
                <label htmlFor="reg-bio" className="block text-xs font-semibold text-[#2D1B3D]">
                  Giới thiệu ngắn về âm nhạc của bạn
                </label>
                <textarea
                  id="reg-bio"
                  rows={2}
                  value={artistBio}
                  onChange={(e) => setArtistBio(e.target.value)}
                  placeholder="Phong cách âm nhạc, thành phố hoặc nhóm sinh viên của bạn..."
                  className="neu-input mt-1.5 w-full rounded-2xl p-3.5 text-sm text-[#2D1B3D]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="neu-btn-primary h-12 w-full rounded-2xl text-sm font-bold text-white disabled:opacity-60"
            >
              {loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
            </button>
          </form>
        )}

        {tab === 'admin' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl p-4 text-xs text-[#2D1B3D] space-y-2 neu-inset">
              <div className="flex items-center gap-2 font-bold text-[#6D28D9]">
                <ShieldCheck className="h-4 w-4 text-[#8B5CF6] shrink-0" />
                Xác thực Quản trị viên nền tảng MUSE
              </div>
              <p className="leading-relaxed text-[#645378]">
                Đăng nhập bằng tài khoản Quản trị viên Google đã được cấp quyền để quản lý kho nhạc, xem thống kê và phân quyền quản trị cho các thành viên.
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="neu-btn-primary h-12 w-full rounded-2xl text-sm font-bold text-white disabled:opacity-60"
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập Google (Quản trị viên)'}
            </button>

            {(adminClaimed || hasEnvAdminPasscode) && (
              <div className="pt-2">
                <div className="neu-divider mb-3" />
                <button
                  type="button"
                  onClick={() => setShowAdminPasscodeForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#645378] hover:text-[#6D28D9]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {showAdminPasscodeForm
                    ? 'Ẩn đăng nhập bằng mật khẩu quản trị'
                    : 'Hoặc đăng nhập bằng mật khẩu quản trị'}
                </button>

                {showAdminPasscodeForm && (
                  <form onSubmit={handleAdminPasscodeSubmit} className="mt-3 space-y-3">
                    {!adminClaimed && (
                      <>
                        <div>
                          <label htmlFor="admin-email" className="block text-xs font-semibold text-[#2D1B3D]">
                            Email quản trị viên
                          </label>
                          <input
                            id="admin-email"
                            type="email"
                            required
                            value={adminEmail}
                            onChange={(e) => setAdminEmail(e.target.value)}
                            className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                          />
                        </div>
                        <div>
                          <label htmlFor="admin-display" className="block text-xs font-semibold text-[#2D1B3D]">
                            Tên hiển thị quản trị
                          </label>
                          <input
                            id="admin-display"
                            type="text"
                            required
                            value={adminDisplayName}
                            onChange={(e) => setAdminDisplayName(e.target.value)}
                            className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <label htmlFor="admin-pw" className="block text-xs font-semibold text-[#2D1B3D]">
                        Mật khẩu quản trị
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="admin-pw"
                          type={showAdminPw ? 'text' : 'password'}
                          required
                          value={adminPasscode}
                          onChange={(e) => setAdminPasscode(e.target.value)}
                          placeholder="Nhập mật khẩu quản trị"
                          className="neu-input h-10 w-full rounded-2xl pr-10 pl-3.5 text-xs text-[#2D1B3D]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPw((v) => !v)}
                          className="absolute top-1/2 right-3 -translate-y-1/2 text-[#645378] hover:text-[#2D1B3D]"
                          aria-label={showAdminPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        >
                          {showAdminPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="neu-btn h-11 w-full rounded-2xl text-xs font-bold text-[#6D28D9] disabled:opacity-60"
                    >
                      {loading
                        ? 'Đang xác thực...'
                        : adminClaimed
                          ? 'Đăng nhập quản trị'
                          : 'Kích hoạt tài khoản quản trị'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
