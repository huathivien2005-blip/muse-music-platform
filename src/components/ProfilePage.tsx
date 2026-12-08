import React, { useEffect, useState } from 'react';
import { LogOut, Music2, Pencil, Trash2, Upload } from 'lucide-react';
import type { Song, User } from '../types';
import {
  deleteSong,
  logoutAccount,
  switchUserRole,
  updateAccountProfile,
} from '../services/api';
import { CoverArt } from './CoverArt';

interface ProfilePageProps {
  user: User | null;
  mySongs: Song[];
  onOpenAuth: () => void;
  onUserUpdated: (user: User) => void;
  onUserLoggedOut: () => void;
  onSongDeleted: (songId: string) => void;
  onOpenUploadModal: () => void;
  onToast: (msg: string) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  mySongs,
  onOpenAuth,
  onUserUpdated,
  onUserLoggedOut,
  onSongDeleted,
  onOpenUploadModal,
  onToast,
}) => {
  const [editing, setEditing] = useState(false);
  const [editUsername, setEditUsername] = useState(user?.username || '');
  const [editDisplayName, setEditDisplayName] = useState(user?.displayName || '');
  const [editArtistBio, setEditArtistBio] = useState(user?.artistBio || '');
  const [saving, setSaving] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    if (user) {
      setEditUsername(user.username);
      setEditDisplayName(user.displayName);
      setEditArtistBio(user.artistBio || '');
    }
  }, [user?.id, user?.username, user?.displayName, user?.artistBio]);

  if (!user) {
    return (
      <section className="mx-auto max-w-2xl rounded-[32px] p-10 text-center neu-extruded">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl neu-inset-deep animate-float">
          <Music2 className="h-8 w-8 text-[#8B5CF6]" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-extrabold text-[#2D1B3D]">
          Hồ sơ cá nhân MUSE
        </h1>
        <p className="mt-2 text-sm text-[#645378]">
          Đăng nhập tài khoản cá nhân để quản lý tên người dùng, tên tài khoản và danh sách bài hát đã gửi.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="neu-btn-primary mt-6 h-12 rounded-2xl px-7 text-sm font-bold text-white"
        >
          Đăng nhập hoặc đăng ký
        </button>
      </section>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateAccountProfile({
        username: editUsername,
        displayName: editDisplayName,
        artistBio: editArtistBio,
      });
      onUserUpdated(updated);
      setEditing(false);
      onToast(`Đã cập nhật thông tin: ${updated.displayName} (@${updated.username}).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật thông tin.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleSwitch = async () => {
    if (user.role === 'admin') return;
    setSwitchingRole(true);
    try {
      const nextRole = user.role === 'artist' ? 'listener' : 'artist';
      const updated = await switchUserRole(nextRole);
      onUserUpdated(updated);
      onToast(
        updated.role === 'artist'
          ? 'Đã chuyển sang vai trò Nghệ sĩ độc lập.'
          : 'Đã chuyển sang vai trò Thành viên.'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể chuyển vai trò.');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleDeleteMySong = async (songId: string) => {
    try {
      await deleteSong(songId);
      onSongDeleted(songId);
      onToast('Đã xóa bài hát.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa bài hát.');
    }
  };

  const handleLogout = async () => {
    await logoutAccount();
    onUserLoggedOut();
  };

  return (
    <div className="space-y-8">
      {/* Strictly display ONLY user.displayName and @user.username (never personal email or join date) */}
      <section className="rounded-[32px] p-6 sm:p-8 neu-extruded">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-[#6D28D9]">
              {user.role === 'admin'
                ? 'Quản trị viên nền tảng'
                : user.role === 'artist'
                  ? 'Nghệ sĩ độc lập'
                  : 'Thành viên MUSE'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
              {user.displayName}
            </h1>
            <p className="mt-1.5 text-sm text-[#645378]">
              Tên tài khoản:{' '}
              <span className="font-mono font-bold text-[#8B5CF6]">@{user.username}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#2D1B3D]"
            >
              <Pencil className="h-3.5 w-3.5 text-[#8B5CF6]" />
              {editing ? 'Đóng chỉnh sửa' : 'Sửa thông tin'}
            </button>

            {user.role !== 'admin' && (
              <button
                type="button"
                disabled={switchingRole}
                onClick={() => void handleRoleSwitch()}
                className="neu-btn h-11 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] disabled:opacity-60"
              >
                {switchingRole
                  ? 'Đang cập nhật...'
                  : user.role === 'artist'
                    ? 'Đổi sang Thành viên'
                    : 'Chuyển thành Nghệ sĩ độc lập'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenUploadModal}
              className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Đăng bài hát mới
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#2D1B3D]"
            >
              <LogOut className="h-4 w-4 text-[#645378]" />
              Đăng xuất
            </button>
          </div>
        </div>

        {editing && (
          <form onSubmit={handleSave} className="mt-6 grid gap-4 pt-5 sm:grid-cols-2">
            <div className="sm:col-span-2 neu-divider" />
            <div>
              <label htmlFor="profile-username" className="block text-xs font-semibold text-[#2D1B3D]">
                Tên tài khoản *
              </label>
              <input
                id="profile-username"
                type="text"
                required
                minLength={3}
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-3.5 text-sm text-[#2D1B3D]"
              />
            </div>
            <div>
              <label htmlFor="profile-display" className="block text-xs font-semibold text-[#2D1B3D]">
                Tên người dùng *
              </label>
              <input
                id="profile-display"
                type="text"
                required
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-3.5 text-sm text-[#2D1B3D]"
              />
            </div>
            {user.role === 'artist' && (
              <div className="sm:col-span-2">
                <label htmlFor="profile-bio" className="block text-xs font-semibold text-[#2D1B3D]">
                  Giới thiệu nghệ sĩ
                </label>
                <textarea
                  id="profile-bio"
                  rows={2}
                  value={editArtistBio}
                  onChange={(e) => setEditArtistBio(e.target.value)}
                  className="neu-input mt-1.5 w-full rounded-2xl p-3.5 text-sm text-[#2D1B3D]"
                />
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="neu-btn-primary h-11 rounded-2xl px-6 text-xs font-bold text-white"
              >
                {saving ? 'Đang lưu...' : 'Lưu thông tin'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Submitted Songs & Moderation Status */}
      <section className="rounded-[32px] p-6 sm:p-8 neu-extruded">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
              Bài hát bạn đã gửi ({mySongs.length})
            </h2>
            <p className="mt-1 text-xs text-[#645378]">
              {user.role === 'admin'
                ? 'Tài khoản Quản trị viên có quyền phê duyệt và công khai ngay.'
                : 'Bài hát do nghệ sĩ và thành viên tải lên sẽ ở trạng thái Chờ duyệt cho đến khi Quản trị viên phê duyệt công khai.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
          >
            <Upload className="h-3.5 w-3.5" />
            Tải bài hát mới
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {mySongs.length === 0 ? (
            <div className="rounded-2xl p-8 text-center neu-inset">
              <p className="text-sm text-[#645378]">Bạn chưa gửi bài hát nào lên nền tảng.</p>
            </div>
          ) : (
            mySongs.map((s) => {
              const statusText =
                s.approvalStatus === 'pending'
                  ? 'Đang chờ Admin duyệt'
                  : s.approvalStatus === 'rejected'
                    ? 'Chưa được duyệt'
                    : s.visibility === 'private'
                      ? 'Đã duyệt (Riêng tư)'
                      : 'Đã duyệt công khai';
              const statusColor =
                s.approvalStatus === 'pending'
                  ? 'text-[#6D28D9]'
                  : s.approvalStatus === 'rejected'
                    ? 'text-rose-600'
                    : 'text-emerald-700';

              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 neu-extruded-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CoverArt
                      src={s.coverUrl}
                      alt={s.title}
                      title={s.title}
                      size="sm"
                      className="h-11 w-11 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#2D1B3D]">{s.title}</p>
                      <p className="truncate text-xs text-[#645378]">
                        {s.artistName} · {s.genre} ·{' '}
                        <span className={`font-bold ${statusColor}`}>{statusText}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMySong(s.id)}
                    className="neu-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#645378] hover:text-rose-600"
                    aria-label={`Xóa ${s.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
