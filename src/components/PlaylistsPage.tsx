import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Globe,
  ImagePlus,
  ListPlus,
  Lock,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ContentVisibility, Playlist, Song, User } from '../types';
import {
  createPlaylist,
  deletePlaylist,
  updatePlaylistDetails,
  uploadCoverImage,
} from '../services/api';
import { CoverArt } from './CoverArt';
import { SongCard } from './SongCard';
import { hasPlayableSource } from '../utils/embedParser';
import { usePlayer } from '../context/PlayerContext';

interface PlaylistsPageProps {
  playlists: Playlist[];
  songs: Song[];
  user: User | null;
  selectedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string | null) => void;
  favoriteSongIds: string[];
  onToggleFavorite: (songId: string) => void;
  onSelectSong: (song: Song) => void;
  onSelectArtistByName: (artistName: string) => void;
  onSelectAlbum: (albumId: string) => void;
  onOpenAuth: () => void;
  onPlaylistCreated: (pl: Playlist) => void;
  onPlaylistUpdated: (pl: Playlist) => void;
  onPlaylistDeleted: (playlistId: string) => void;
  onToast: (msg: string) => void;
  songRatingMap: Map<string, { avg: number; count: number }>;
}

const PRESET_COVERS = [
  { label: 'Đêm mưa', value: '/src/assets/images/playlist_dem_mua_1796132620238.jpg' },
  { label: 'Thanh xuân', value: '/src/assets/images/playlist_thanh_xuan_1796132653479.jpg' },
  { label: 'Underground', value: '/src/assets/images/playlist_underground_saigon_1796132706790.jpg' },
  { label: 'Sáng tác', value: '/src/assets/images/playlist_goc_sang_tac_1796132707042.jpg' },
  { label: 'Tím Khói', value: 'svg-preset:rose' },
];

export const PlaylistsPage: React.FC<PlaylistsPageProps> = ({
  playlists,
  songs,
  user,
  selectedPlaylistId,
  onSelectPlaylist,
  favoriteSongIds,
  onToggleFavorite,
  onSelectSong,
  onSelectArtistByName,
  onSelectAlbum,
  onOpenAuth,
  onPlaylistCreated,
  onPlaylistUpdated,
  onPlaylistDeleted,
  onToast,
  songRatingMap,
}) => {
  const { playSong, addToQueue } = usePlayer();

  const [scopeFilter, setScopeFilter] = useState<'all' | 'curated' | 'mine'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [newTitle, setNewTitle] = useState('');
  const [newMood, setNewMood] = useState('Chill đêm khuya · Indie Pop');
  const [newDesc, setNewDesc] = useState('');
  const [newCover, setNewCover] = useState(PRESET_COVERS[0].value);
  const [newVisibility, setNewVisibility] = useState<ContentVisibility>('public');
  const [newSongIds, setNewSongIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const createFileRef = useRef<HTMLInputElement | null>(null);

  // Edit active playlist state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editMood, setEditMood] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCover, setEditCover] = useState('');
  const [editVisibility, setEditVisibility] = useState<ContentVisibility>('public');
  const [savingEdit, setSavingEdit] = useState(false);
  const [addSongId, setAddSongId] = useState('');
  const editFileRef = useRef<HTMLInputElement | null>(null);

  const visiblePlaylists = useMemo(() => {
    return playlists.filter((pl) => {
      const isMine = Boolean(user && pl.curatorUserId === user.id);
      const isAdmin = user?.role === 'admin';
      if (pl.visibility === 'private' && !isMine && !isAdmin) return false;
      if (scopeFilter === 'mine') return isMine;
      if (scopeFilter === 'curated') return !pl.isPersonal;
      return true;
    });
  }, [playlists, scopeFilter, user]);

  const activePlaylist = useMemo(() => {
    if (selectedPlaylistId) {
      const found = visiblePlaylists.find((p) => p.id === selectedPlaylistId);
      if (found) return found;
    }
    return visiblePlaylists[0] || null;
  }, [visiblePlaylists, selectedPlaylistId]);

  const userEditablePlaylists = useMemo(
    () =>
      user
        ? playlists.filter((p) => p.curatorUserId === user.id || user.role === 'admin')
        : [],
    [playlists, user]
  );

  useEffect(() => {
    setIsEditing(false);
    if (activePlaylist) {
      setEditTitle(activePlaylist.title);
      setEditMood(activePlaylist.moodOrGenre);
      setEditDesc(activePlaylist.description);
      setEditCover(activePlaylist.coverUrl);
      setEditVisibility(activePlaylist.visibility || 'public');
    }
  }, [activePlaylist?.id]);

  const getSongsForPlaylist = (pl: Playlist): Song[] => {
    const baseSongs = pl.songIds
      .map((id) => songs.find((s) => s.id === id))
      .filter((s): s is Song => Boolean(s));
    if (pl.id !== 'pl-goc-sang-tac') {
      return baseSongs;
    }
    const seen = new Set(baseSongs.map((s) => s.id));
    const extras = songs.filter((s) => s.isOriginalGroupWork && !seen.has(s.id));
    return [...extras, ...baseSongs];
  };

  const canEditActive = Boolean(
    user &&
      activePlaylist &&
      (activePlaylist.curatorUserId === user.id || user.role === 'admin')
  );

  const handleUploadCover = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'create' | 'edit'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const { url } = await uploadCoverImage(file);
      if (target === 'create') setNewCover(url);
      else setEditCover(url);
      onToast('Đã tải ảnh bìa playlist lên thành công.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải ảnh bìa.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setCreating(true);
    try {
      const { playlist } = await createPlaylist({
        title: newTitle,
        moodOrGenre: newMood,
        description: newDesc,
        coverUrl: newCover,
        songIds: newSongIds,
        visibility: newVisibility,
      });
      onPlaylistCreated(playlist);
      onSelectPlaylist(playlist.id);
      setShowCreateForm(false);
      setNewTitle('');
      setNewDesc('');
      setNewSongIds([]);
      onToast(`Đã tạo playlist "${playlist.title}" theo tài khoản của bạn.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tạo playlist.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlaylist) return;
    setSavingEdit(true);
    try {
      const updated = await updatePlaylistDetails(activePlaylist.id, {
        title: editTitle,
        moodOrGenre: editMood,
        description: editDesc,
        coverUrl: editCover,
        visibility: editVisibility,
      });
      onPlaylistUpdated(updated);
      setIsEditing(false);
      onToast(`Đã lưu chỉnh sửa playlist "${updated.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật playlist.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUpdateSongOrder = async (nextIds: string[], toastText: string) => {
    if (!activePlaylist) return;
    try {
      const updated = await updatePlaylistDetails(activePlaylist.id, { songIds: nextIds });
      onPlaylistUpdated(updated);
      onToast(toastText);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật danh sách bài hát.');
    }
  };

  const handleMoveSong = (idx: number, direction: -1 | 1) => {
    if (!activePlaylist) return;
    const targetIdx = idx + direction;
    const ids = [...activePlaylist.songIds];
    if (targetIdx < 0 || targetIdx >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(targetIdx, 0, moved);
    void handleUpdateSongOrder(ids, 'Đã cập nhật thứ tự phát bài hát.');
  };

  const handleRemoveSongFromPl = (songId: string) => {
    if (!activePlaylist) return;
    const nextIds = activePlaylist.songIds.filter((id) => id !== songId);
    void handleUpdateSongOrder(nextIds, 'Đã xóa bài hát khỏi playlist.');
  };

  const handleAddSongToActive = () => {
    if (!activePlaylist || !addSongId) return;
    if (activePlaylist.songIds.includes(addSongId)) {
      onToast('Bài hát này đã có trong playlist.');
      return;
    }
    const nextIds = [...activePlaylist.songIds, addSongId];
    setAddSongId('');
    void handleUpdateSongOrder(nextIds, 'Đã thêm bài hát vào playlist.');
  };

  const handleDeleteActive = async () => {
    if (!activePlaylist) return;
    try {
      await deletePlaylist(activePlaylist.id);
      onPlaylistDeleted(activePlaylist.id);
      onSelectPlaylist(null);
      onToast(`Đã xóa playlist "${activePlaylist.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa playlist.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Playlist & Danh sách phát cá nhân
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            Nghe các tuyển tập theo tâm trạng hoặc tự tạo, đổi ảnh bìa và sắp xếp thứ tự playlist của riêng bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {user && (
            <div className="inline-flex gap-1.5 rounded-2xl p-1.5 neu-inset">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'curated', label: 'MUSE Tuyển chọn' },
                { id: 'mine', label: 'Của tôi' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setScopeFilter(t.id as 'all' | 'curated' | 'mine')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-300 ${
                    scopeFilter === t.id
                      ? 'neu-extruded-sm text-[#6D28D9]'
                      : 'text-[#645378] hover:text-[#2D1B3D]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (!user) {
                onOpenAuth();
              } else {
                setShowCreateForm((v) => !v);
              }
            }}
            className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {user ? 'Tạo playlist mới' : 'Đăng nhập để tạo playlist'}
          </button>
        </div>
      </div>

      {/* Create Personal Playlist Form */}
      {showCreateForm && user && (
        <section className="rounded-[32px] p-6 sm:p-8 neu-extruded">
          <div className="flex items-center justify-between pb-4">
            <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
              Tạo playlist cá nhân mới
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378]"
              aria-label="Đóng biểu mẫu tạo playlist"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleCreatePlaylist} className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="create-pl-title" className="block text-xs font-semibold text-[#2D1B3D]">
                Tên playlist *
              </label>
              <input
                id="create-pl-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ví dụ: Đêm mưa nghe acoustic"
                className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
            </div>

            <div>
              <label htmlFor="create-pl-mood" className="block text-xs font-semibold text-[#2D1B3D]">
                Chủ đề / Thể loại
              </label>
              <input
                id="create-pl-mood"
                type="text"
                value={newMood}
                onChange={(e) => setNewMood(e.target.value)}
                className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Chế độ hiển thị</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewVisibility('public')}
                  className={`flex h-11 items-center justify-center gap-1.5 rounded-2xl text-xs font-bold ${
                    newVisibility === 'public' ? 'neu-inset text-[#6D28D9]' : 'neu-btn text-[#645378]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Công khai
                </button>
                <button
                  type="button"
                  onClick={() => setNewVisibility('private')}
                  className={`flex h-11 items-center justify-center gap-1.5 rounded-2xl text-xs font-bold ${
                    newVisibility === 'private' ? 'neu-inset text-[#6D28D9]' : 'neu-btn text-[#645378]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  Riêng tư
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="create-pl-cover" className="block text-xs font-semibold text-[#2D1B3D]">
                Ảnh bìa playlist
              </label>
              <div className="mt-2 flex items-center gap-2.5">
                <CoverArt
                  src={newCover}
                  alt="Xem trước ảnh bìa"
                  title={newTitle || 'Playlist'}
                  size="sm"
                  className="h-11 w-11 shrink-0 rounded-xl"
                />
                <input
                  id="create-pl-cover"
                  type="text"
                  value={newCover}
                  onChange={(e) => setNewCover(e.target.value)}
                  className="neu-input h-11 min-w-0 flex-1 rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                />
                <input
                  ref={createFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleUploadCover(e, 'create')}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => createFileRef.current?.click()}
                  className="neu-btn inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#6D28D9]"
                >
                  <ImagePlus className="h-4 w-4" />
                  Chọn ảnh
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="create-pl-desc" className="block text-xs font-semibold text-[#2D1B3D]">
                Mô tả playlist *
              </label>
              <textarea
                id="create-pl-desc"
                required
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Ghi chú không khí hoặc câu chuyện của playlist này..."
                className="neu-input mt-2 w-full rounded-2xl p-3.5 text-sm text-[#2D1B3D]"
              />
            </div>

            <div className="md:col-span-2">
              <p className="text-xs font-semibold text-[#2D1B3D]">
                Chọn bài hát ban đầu ({newSongIds.length} bài)
              </p>
              <div className="mt-2 grid max-h-44 gap-2 overflow-y-auto rounded-2xl p-3.5 neu-inset sm:grid-cols-2">
                {songs.map((s) => {
                  const checked = newSongIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-[#2D1B3D] hover:bg-[#F8C8DC]/35"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewSongIds((prev) =>
                            checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                          )
                        }
                        className="h-3.5 w-3.5 accent-[#8B5CF6]"
                      />
                      <span className="truncate">
                        {s.title} — {s.artistName}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="neu-btn-primary h-11 rounded-2xl px-6 text-xs font-bold text-white disabled:opacity-60"
              >
                {creating ? 'Đang tạo...' : 'Lưu playlist mới'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="neu-divider" />

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-3.5 lg:col-span-5">
          {visiblePlaylists.length === 0 ? (
            <div className="rounded-3xl p-8 text-center neu-inset">
              <p className="text-sm font-semibold text-[#645378]">
                Chưa có playlist nào trong mục này.
              </p>
            </div>
          ) : (
            visiblePlaylists.map((pl) => {
              const isActive = activePlaylist?.id === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onSelectPlaylist(pl.id)}
                  className={`flex w-full items-center gap-4 rounded-3xl p-4 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
                    isActive
                      ? 'neu-inset ring-2 ring-[#8B5CF6]/45'
                      : 'neu-extruded-sm neu-extruded-hover'
                  }`}
                >
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl p-1 neu-inset-sm">
                    <CoverArt
                      src={pl.coverUrl}
                      alt={pl.title}
                      title={pl.title}
                      size="sm"
                      className="h-full w-full rounded-xl"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[11px] font-bold text-[#6D28D9]">
                        {pl.moodOrGenre}
                      </p>
                      {pl.visibility === 'private' && (
                        <Lock className="h-3 w-3 shrink-0 text-[#D96AA7]" />
                      )}
                    </div>
                    <h2 className="truncate font-display text-base font-bold text-[#2D1B3D]">
                      {pl.title}
                    </h2>
                    <p className="mt-0.5 line-clamp-1 text-xs text-[#645378]">
                      {pl.description}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {activePlaylist && (() => {
            const plSongs = getSongsForPlaylist(activePlaylist);
            const playableSongs = plSongs.filter((s) => hasPlayableSource(s));

            return (
              <div className="rounded-[32px] p-6 sm:p-8 neu-extruded">
                <div className="flex flex-col gap-6 pb-6 sm:flex-row sm:items-center">
                  <div className="h-36 w-36 shrink-0 overflow-hidden rounded-3xl p-2 neu-inset-deep">
                    <CoverArt
                      src={activePlaylist.coverUrl}
                      alt={activePlaylist.title}
                      title={activePlaylist.title}
                      className="h-full w-full rounded-2xl"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#6D28D9]">
                      <span>{activePlaylist.moodOrGenre}</span>
                      {activePlaylist.visibility === 'private' && (
                        <span className="inline-flex items-center gap-1 text-[#D96AA7]">
                          · <Lock className="h-3 w-3" /> Riêng tư
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
                      {activePlaylist.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#645378]">
                      {activePlaylist.description}
                    </p>
                    <p className="mt-2 text-xs font-medium text-[#645378]">
                      Tạo bởi {activePlaylist.curatorName} · {plSongs.length} bài hát
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      {playableSongs.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => playSong(playableSongs[0], playableSongs)}
                            className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white"
                          >
                            <Play className="h-3.5 w-3.5 fill-white" />
                            Phát toàn bộ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              playableSongs.forEach((s) => addToQueue(s));
                              onToast(`Đã thêm ${playableSongs.length} bài hát vào hàng đợi.`);
                            }}
                            className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#2D1B3D]"
                          >
                            <ListPlus className="h-3.5 w-3.5 text-[#8B5CF6]" />
                            Thêm hàng đợi
                          </button>
                        </>
                      )}

                      {canEditActive && (
                        <button
                          type="button"
                          onClick={() => setIsEditing((v) => !v)}
                          className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {isEditing ? 'Xong chỉnh sửa' : 'Chỉnh sửa'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Owner Metadata & Cover Editor */}
                {canEditActive && isEditing && (
                  <form
                    onSubmit={handleSaveMetadata}
                    className="mb-6 space-y-4 rounded-3xl p-5 neu-inset"
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#2D1B3D]">
                          Tên playlist
                        </label>
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#2D1B3D]">
                          Chủ đề / Tâm trạng
                        </label>
                        <input
                          type="text"
                          value={editMood}
                          onChange={(e) => setEditMood(e.target.value)}
                          className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#2D1B3D]">
                          Quyền riêng tư
                        </label>
                        <select
                          value={editVisibility}
                          onChange={(e) => setEditVisibility(e.target.value as ContentVisibility)}
                          className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                        >
                          <option value="public">Công khai</option>
                          <option value="private">Riêng tư (chỉ mình tôi)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#2D1B3D]">
                          Đổi ảnh bìa
                        </label>
                        <div className="mt-1.5 flex gap-2">
                          <input
                            type="text"
                            value={editCover}
                            onChange={(e) => setEditCover(e.target.value)}
                            className="neu-input h-10 min-w-0 flex-1 rounded-2xl px-3 text-xs text-[#2D1B3D]"
                          />
                          <input
                            ref={editFileRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => void handleUploadCover(e, 'edit')}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingCover}
                            onClick={() => editFileRef.current?.click()}
                            className="neu-btn h-10 rounded-2xl px-3 text-xs font-bold text-[#6D28D9]"
                          >
                            Ảnh
                          </button>
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#2D1B3D]">Mô tả</label>
                        <textarea
                          rows={2}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="neu-input mt-1.5 w-full rounded-2xl p-3 text-xs text-[#2D1B3D]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {(activePlaylist.isPersonal || user?.role === 'admin') && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteActive()}
                          className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa playlist
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="neu-btn-primary ml-auto h-10 rounded-2xl px-5 text-xs font-bold text-white"
                      >
                        {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Quick Add Song to Editable Playlist */}
                {canEditActive && (
                  <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-2xl p-3.5 neu-inset">
                    <select
                      aria-label="Chọn bài hát thêm vào playlist"
                      value={addSongId}
                      onChange={(e) => setAddSongId(e.target.value)}
                      className="neu-input h-10 min-w-[200px] flex-1 rounded-xl px-3 text-xs text-[#2D1B3D]"
                    >
                      <option value="">+ Chọn bài hát thêm vào playlist này...</option>
                      {songs
                        .filter((s) => !activePlaylist.songIds.includes(s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} — {s.artistName}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addSongId}
                      onClick={handleAddSongToActive}
                      className="neu-btn h-10 rounded-xl px-4 text-xs font-bold text-[#6D28D9] disabled:opacity-50"
                    >
                      Thêm bài hát
                    </button>
                  </div>
                )}

                <div className="neu-divider mb-5" />

                <div className="space-y-3">
                  {plSongs.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[#645378]">
                      Playlist này chưa có bài hát nào.
                    </p>
                  ) : (
                    plSongs.map((song, idx) => (
                      <div key={song.id} className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <SongCard
                            song={song}
                            index={idx}
                            layout="row"
                            isFavorite={favoriteSongIds.includes(song.id)}
                            onToggleFavorite={onToggleFavorite}
                            onSelectSong={onSelectSong}
                            onSelectArtist={onSelectArtistByName}
                            onSelectAlbum={onSelectAlbum}
                            userPlaylists={userEditablePlaylists}
                            queueContext={plSongs}
                            ratingSummary={songRatingMap.get(song.id)}
                          />
                        </div>
                        {canEditActive && activePlaylist.songIds.includes(song.id) && (
                          <div className="flex shrink-0 flex-col gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveSong(idx, -1)}
                              className="neu-btn flex h-7 w-7 items-center justify-center rounded-lg text-[#645378] hover:text-[#6D28D9] disabled:opacity-35"
                              aria-label={`Đưa ${song.title} lên trên`}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx >= activePlaylist.songIds.length - 1}
                              onClick={() => handleMoveSong(idx, 1)}
                              className="neu-btn flex h-7 w-7 items-center justify-center rounded-lg text-[#645378] hover:text-[#6D28D9] disabled:opacity-35"
                              aria-label={`Đưa ${song.title} xuống dưới`}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSongFromPl(song.id)}
                              className="neu-btn flex h-7 w-7 items-center justify-center rounded-lg text-[#645378] hover:text-rose-600"
                              aria-label={`Xóa ${song.title} khỏi playlist`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
