import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Disc,
  Eye,
  EyeOff,
  FileAudio,
  ImagePlus,
  Mic,
  Music2,
  Pencil,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Album,
  Artist,
  ContentVisibility,
  Genre,
  Mood,
  Podcast,
  PodcastCategory,
  Song,
  User,
} from '../types';
import {
  createAlbum,
  createPodcast,
  deleteAlbum,
  deletePodcast,
  deleteSong,
  updateAlbum,
  updatePodcast,
  updateSongAdmin,
  uploadAudioMp3,
  uploadCoverImage,
} from '../services/api';
import { hasPlayableSource } from '../utils/embedParser';
import { matchesSearchQuery } from '../utils/searchUtils';
import { CoverArt } from './CoverArt';
import { AdminStatsPanel } from './AdminStatsPanel';
import { UploadStudio } from './UploadStudio';
import { usePlayer } from '../context/PlayerContext';

interface AdminContentManagerProps {
  user: User | null;
  songs: Song[];
  albums: Album[];
  podcasts: Podcast[];
  onSongCreated: (song: Song, createdArtist?: Artist) => void;
  onSongUpdated: (song: Song) => void;
  onSongDeleted: (songId: string) => void;
  onAlbumCreated: (album: Album) => void;
  onAlbumUpdated: (album: Album) => void;
  onAlbumDeleted: (albumId: string) => void;
  onPodcastCreated: (podcast: Podcast) => void;
  onPodcastUpdated: (podcast: Podcast) => void;
  onPodcastDeleted: (podcastId: string) => void;
  onMemberRoleUpdated: (userId: string, role: User['role']) => void;
  onOpenAuth: () => void;
  onToast: (msg: string) => void;
}

type AdminSection = 'pending' | 'songs' | 'albums' | 'podcasts' | 'stats';

const GENRES: Genre[] = [
  'Indie Pop',
  'Lo-fi / Acoustic',
  'Underground / Rap',
  'Rock / Alternative',
  'Nhạc Sinh Viên',
  'Sáng tác gốc',
];

const MOODS: Mood[] = [
  'Chill đêm khuya',
  'Thanh xuân rực rỡ',
  'Sâu lắng suy tư',
  'Năng lượng đường phố',
  'Mộc mạc sinh viên',
];

export const AdminContentManager: React.FC<AdminContentManagerProps> = ({
  user,
  songs,
  albums,
  podcasts,
  onSongCreated,
  onSongUpdated,
  onSongDeleted,
  onAlbumCreated,
  onAlbumUpdated,
  onAlbumDeleted,
  onPodcastCreated,
  onPodcastUpdated,
  onPodcastDeleted,
  onMemberRoleUpdated,
  onOpenAuth,
  onToast,
}) => {
  const { playSong, playPodcast } = usePlayer();
  const [section, setSection] = useState<AdminSection>('pending');

  // Song management state
  const [songQuery, setSongQuery] = useState('');
  const [songStatusFilter, setSongStatusFilter] = useState<'all' | 'public' | 'private' | 'pending'>('all');
  const [showNewSongUpload, setShowNewSongUpload] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sArtist, setSArtist] = useState('');
  const [sAlbumId, setSAlbumId] = useState('');
  const [sCover, setSCover] = useState('');
  const [sGenre, setSGenre] = useState<Genre>('Indie Pop');
  const [sMood, setSMood] = useState<Mood>('Chill đêm khuya');
  const [sBpm, setSBpm] = useState('');
  const [sVisibility, setSVisibility] = useState<ContentVisibility>('public');
  const [sApproval, setSApproval] = useState<'approved' | 'pending' | 'rejected'>('approved');
  const [sDesc, setSDesc] = useState('');
  const [sLyrics, setSLyrics] = useState('');
  const [sSourceUrl, setSSourceUrl] = useState('');
  const [sDurationSec, setSDurationSec] = useState<number | undefined>(undefined);
  const [savingSong, setSavingSong] = useState(false);
  const [uploadingSongMedia, setUploadingSongMedia] = useState(false);
  const editSongCoverRef = useRef<HTMLInputElement | null>(null);
  const editSongMp3Ref = useRef<HTMLInputElement | null>(null);

  // Album management state
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null);
  const [alTitle, setAlTitle] = useState('');
  const [alArtist, setAlArtist] = useState('');
  const [alYear, setAlYear] = useState('2025');
  const [alGenre, setAlGenre] = useState('Indie Pop');
  const [alCover, setAlCover] = useState('/src/assets/images/album_vinyl_cover_1796738649168.jpg');
  const [alDesc, setAlDesc] = useState('');
  const [alSongIds, setAlSongIds] = useState<string[]>([]);
  const [savingAlbum, setSavingAlbum] = useState(false);
  const albumCoverRef = useRef<HTMLInputElement | null>(null);

  // Podcast management state
  const [editingPodId, setEditingPodId] = useState<string | null>(null);
  const [podTitle, setPodTitle] = useState('');
  const [podHost, setPodHost] = useState('');
  const [podCategory, setPodCategory] = useState<PodcastCategory>('Podcast');
  const [podTopic, setPodTopic] = useState('Âm nhạc độc lập');
  const [podCover, setPodCover] = useState('/src/assets/images/podcast_studio_mic_1796738628202.jpg');
  const [podSourceUrl, setPodSourceUrl] = useState('');
  const [podDuration, setPodDuration] = useState<number | undefined>(undefined);
  const [podVisibility, setPodVisibility] = useState<ContentVisibility>('public');
  const [podDesc, setPodDesc] = useState('');
  const [savingPod, setSavingPod] = useState(false);
  const [uploadingPodMedia, setUploadingPodMedia] = useState(false);
  const podCoverRef = useRef<HTMLInputElement | null>(null);
  const podMp3Ref = useRef<HTMLInputElement | null>(null);

  if (!user || user.role !== 'admin') {
    return (
      <section className="mx-auto max-w-2xl rounded-[32px] p-10 text-center neu-extruded">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl neu-inset-deep">
          <ShieldAlert className="h-8 w-8 text-rose-600" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-extrabold text-[#2D1B3D]">
          Khu vực Quản trị nội dung
        </h1>
        <p className="mt-2 text-sm text-[#645378]">
          Trang này chỉ dành riêng cho Quản trị viên được phân quyền. Tài khoản hiện tại không có quyền quản trị kho nhạc.
        </p>
        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="neu-btn-primary mt-6 h-11 rounded-2xl px-6 text-xs font-bold text-white"
          >
            Đăng nhập Quản trị viên
          </button>
        )}
      </section>
    );
  }

  const pendingSongs = songs.filter((s) => s.approvalStatus === 'pending');
  const pendingPodcasts = podcasts.filter((p) => p.approvalStatus === 'pending');
  const pendingTotal = pendingSongs.length + pendingPodcasts.length;

  const filteredSongs = songs.filter((s) => {
    if (songStatusFilter === 'public' && (s.visibility === 'private' || s.approvalStatus !== 'approved')) {
      return false;
    }
    if (songStatusFilter === 'private' && s.visibility !== 'private') return false;
    if (songStatusFilter === 'pending' && s.approvalStatus !== 'pending') return false;
    return matchesSearchQuery(songQuery, [s.title, s.artistName, s.albumName, s.genre, s.mood]);
  });

  const openEditSong = (song: Song) => {
    setEditingSong(song);
    setSTitle(song.title);
    setSArtist(song.artistName);
    setSAlbumId(song.albumId || '');
    setSCover(song.coverUrl);
    setSGenre(song.genre);
    setSMood(song.mood);
    setSBpm(song.bpm ? String(song.bpm) : '');
    setSVisibility(song.visibility || 'public');
    setSApproval(song.approvalStatus || 'approved');
    setSDesc(song.description);
    setSLyrics(song.lyrics || '');
    setSSourceUrl(song.sourceUrl || '');
    setSDurationSec(song.durationSec);
  };

  const handleSaveSongEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSong) return;
    setSavingSong(true);
    try {
      const selectedAl = albums.find((a) => a.id === sAlbumId);
      const parsedBpm = sBpm.trim() ? Number(sBpm) : null;
      const updated = await updateSongAdmin(editingSong.id, {
        title: sTitle,
        artistName: sArtist,
        albumId: selectedAl ? selectedAl.id : '',
        albumName: selectedAl ? selectedAl.title : '',
        coverUrl: sCover,
        genre: sGenre,
        mood: sMood,
        bpm: parsedBpm && Number.isFinite(parsedBpm) ? parsedBpm : null,
        visibility: sVisibility,
        approvalStatus: sApproval,
        description: sDesc,
        lyrics: sLyrics,
        ...(sSourceUrl.trim() && sSourceUrl.trim() !== editingSong.sourceUrl
          ? { sourceUrl: sSourceUrl.trim(), embedUrl: sSourceUrl.trim(), durationSec: sDurationSec }
          : {}),
      });
      onSongUpdated(updated);
      setEditingSong(null);
      onToast(`Đã cập nhật bài hát "${updated.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể lưu chỉnh sửa bài hát.');
    } finally {
      setSavingSong(false);
    }
  };

  const handleQuickApproveSong = async (
    song: Song,
    approvalStatus: 'approved' | 'rejected',
    visibility: ContentVisibility = 'public'
  ) => {
    try {
      const updated = await updateSongAdmin(song.id, { approvalStatus, visibility });
      onSongUpdated(updated);
      onToast(
        approvalStatus === 'approved'
          ? `Đã phê duyệt công khai bài hát "${updated.title}".`
          : `Đã từ chối bài hát "${updated.title}".`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xử lý phê duyệt.');
    }
  };

  const handleQuickToggleVisibility = async (song: Song) => {
    const nextVis: ContentVisibility = song.visibility === 'private' ? 'public' : 'private';
    try {
      const updated = await updateSongAdmin(song.id, { visibility: nextVis });
      onSongUpdated(updated);
      onToast(
        nextVis === 'public'
          ? `"${updated.title}" đã chuyển sang Công khai.`
          : `"${updated.title}" đã chuyển sang Riêng tư.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể đổi trạng thái.');
    }
  };

  const handleDeleteSong = async (song: Song) => {
    try {
      await deleteSong(song.id);
      onSongDeleted(song.id);
      if (editingSong?.id === song.id) setEditingSong(null);
      onToast(`Đã xóa bài hát "${song.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa bài hát.');
    }
  };

  const handleUploadSongEditCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSongMedia(true);
    try {
      const { url } = await uploadCoverImage(file);
      setSCover(url);
      onToast('Đã tải ảnh bìa mới.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải ảnh.');
    } finally {
      setUploadingSongMedia(false);
    }
  };

  const handleUploadSongReplacementMp3 = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSongMedia(true);
    try {
      const { url, durationSec } = await uploadAudioMp3(file);
      setSSourceUrl(url);
      if (durationSec) setSDurationSec(durationSec);
      onToast(`Đã thay tệp MP3 mới "${file.name}". Nhấn Lưu thay đổi để áp dụng.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải tệp MP3 mới.');
    } finally {
      setUploadingSongMedia(false);
    }
  };

  // Album handlers
  const resetAlbumForm = () => {
    setEditingAlbumId(null);
    setAlTitle('');
    setAlArtist('');
    setAlYear('2025');
    setAlGenre('Indie Pop');
    setAlCover('/src/assets/images/album_vinyl_cover_1796738649168.jpg');
    setAlDesc('');
    setAlSongIds([]);
  };

  const startEditAlbum = (al: Album) => {
    setEditingAlbumId(al.id);
    setAlTitle(al.title);
    setAlArtist(al.artistName);
    setAlYear(String(al.releaseYear));
    setAlGenre(al.genre);
    setAlCover(al.coverUrl);
    setAlDesc(al.description);
    setAlSongIds(al.songIds);
  };

  const handleAlbumSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlbum(true);
    try {
      if (editingAlbumId) {
        const updated = await updateAlbum(editingAlbumId, {
          title: alTitle,
          artistName: alArtist,
          releaseYear: Number(alYear) || 2025,
          genre: alGenre,
          coverUrl: alCover,
          description: alDesc,
          songIds: alSongIds,
        });
        onAlbumUpdated(updated);
        onToast(`Đã cập nhật album "${updated.title}".`);
      } else {
        const created = await createAlbum({
          title: alTitle,
          artistName: alArtist,
          releaseYear: Number(alYear) || 2025,
          genre: alGenre,
          coverUrl: alCover,
          description: alDesc,
          songIds: alSongIds,
        });
        onAlbumCreated(created);
        onToast(`Đã tạo album mới "${created.title}".`);
      }
      resetAlbumForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể lưu album.');
    } finally {
      setSavingAlbum(false);
    }
  };

  const handleDeleteAlbum = async (al: Album) => {
    try {
      await deleteAlbum(al.id);
      onAlbumDeleted(al.id);
      if (editingAlbumId === al.id) resetAlbumForm();
      onToast(`Đã xóa album "${al.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa album.');
    }
  };

  // Podcast handlers
  const resetPodcastForm = () => {
    setEditingPodId(null);
    setPodTitle('');
    setPodHost('');
    setPodCategory('Podcast');
    setPodTopic('Âm nhạc độc lập');
    setPodCover('/src/assets/images/podcast_studio_mic_1796738628202.jpg');
    setPodSourceUrl('');
    setPodDuration(undefined);
    setPodVisibility('public');
    setPodDesc('');
  };

  const startEditPodcast = (pod: Podcast) => {
    setEditingPodId(pod.id);
    setPodTitle(pod.title);
    setPodHost(pod.hostName);
    setPodCategory(pod.category);
    setPodTopic(pod.topic);
    setPodCover(pod.coverUrl);
    setPodSourceUrl(pod.sourceUrl || '');
    setPodDuration(pod.durationSec);
    setPodVisibility(pod.visibility);
    setPodDesc(pod.description);
  };

  const handlePodcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPod(true);
    try {
      if (editingPodId) {
        const updated = await updatePodcast(editingPodId, {
          title: podTitle,
          hostName: podHost,
          category: podCategory,
          topic: podTopic,
          coverUrl: podCover,
          sourceUrl: podSourceUrl,
          embedUrl: podSourceUrl,
          durationSec: podDuration,
          visibility: podVisibility,
          description: podDesc,
        });
        onPodcastUpdated(updated);
        onToast(`Đã cập nhật "${updated.title}".`);
      } else {
        const created = await createPodcast({
          title: podTitle,
          hostName: podHost,
          category: podCategory,
          topic: podTopic,
          coverUrl: podCover,
          sourceUrl: podSourceUrl,
          embedUrl: podSourceUrl,
          durationSec: podDuration,
          visibility: podVisibility,
          description: podDesc,
        });
        onPodcastCreated(created);
        onToast(`Đã tạo "${created.title}".`);
      }
      resetPodcastForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể lưu podcast.');
    } finally {
      setSavingPod(false);
    }
  };

  const handleApprovePodcast = async (
    pod: Podcast,
    approvalStatus: 'approved' | 'rejected'
  ) => {
    try {
      const updated = await updatePodcast(pod.id, { approvalStatus, visibility: 'public' });
      onPodcastUpdated(updated);
      onToast(
        approvalStatus === 'approved'
          ? `Đã phê duyệt "${updated.title}".`
          : `Đã từ chối "${updated.title}".`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái podcast.');
    }
  };

  const handleDeletePodcast = async (pod: Podcast) => {
    try {
      await deletePodcast(pod.id);
      onPodcastDeleted(pod.id);
      if (editingPodId === pod.id) resetPodcastForm();
      onToast(`Đã xóa "${pod.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa podcast.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
            <ShieldCheck className="h-4 w-4 text-[#8B5CF6]" />
            Khu vực dành riêng cho Quản trị viên
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Trang Quản trị nội dung MUSE
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            Phê duyệt bài hát mới, chỉnh sửa kho nhạc, thay tệp âm thanh MP3, quản lý album, podcast và phân quyền thành viên.
          </p>
        </div>
      </div>

      {/* Admin Sub-tabs */}
      <div className="inline-flex flex-wrap gap-1.5 rounded-2xl p-1.5 neu-inset">
        {[
          { id: 'pending', label: `Chờ phê duyệt (${pendingTotal})` },
          { id: 'songs', label: `Quản lý bài hát (${songs.length})` },
          { id: 'albums', label: `Album (${albums.length})` },
          { id: 'podcasts', label: `Podcast & Sách nói (${podcasts.length})` },
          { id: 'stats', label: 'Thống kê & Thành viên' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id as AdminSection)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
              section === tab.id
                ? 'neu-extruded-sm text-[#6D28D9]'
                : 'text-[#645378] hover:text-[#2D1B3D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. PENDING MODERATION QUEUE */}
      {section === 'pending' && (
        <section className="space-y-6 rounded-[32px] p-6 sm:p-8 neu-extruded">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
              Hàng đợi kiểm duyệt nội dung mới ({pendingTotal})
            </h2>
            <p className="mt-1 text-xs text-[#645378]">
              Tất cả bài hát và tập podcast do nghệ sĩ hoặc thành viên gửi lên phải được Quản trị viên phê duyệt trước khi hiển thị công khai.
            </p>
          </div>

          {pendingTotal === 0 ? (
            <div className="rounded-3xl p-10 text-center neu-inset">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="mt-3 font-display text-base font-bold text-[#2D1B3D]">
                Hiện không có nội dung nào đang chờ phê duyệt
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingSongs.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-4 rounded-3xl p-5 neu-inset sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <CoverArt
                      src={s.coverUrl}
                      alt={s.title}
                      title={s.title}
                      size="sm"
                      className="h-14 w-14 shrink-0 rounded-2xl"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#D96AA7]">
                        Bài hát mới · {s.uploadedByRole || 'member'}
                      </p>
                      <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                        {s.title}
                      </p>
                      <p className="truncate text-xs text-[#645378]">
                        {s.artistName} · {s.genre} · {s.sourceType.toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasPlayableSource(s) && (
                      <button
                        type="button"
                        onClick={() => playSong(s)}
                        className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#2D1B3D]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Nghe thử
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSection('songs');
                        openEditSong(s);
                      }}
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#6D28D9]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickApproveSong(s, 'approved', 'public')}
                      className="neu-btn-primary inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Duyệt công khai
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleQuickApproveSong(s, 'rejected', 'private')}
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-rose-600"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Từ chối
                    </button>
                  </div>
                </div>
              ))}

              {pendingPodcasts.map((pod) => (
                <div
                  key={pod.id}
                  className="flex flex-col gap-4 rounded-3xl p-5 neu-inset sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <CoverArt
                      src={pod.coverUrl}
                      alt={pod.title}
                      title={pod.title}
                      size="sm"
                      className="h-14 w-14 shrink-0 rounded-2xl"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#D96AA7]">{pod.category} · Chờ duyệt</p>
                      <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                        {pod.title}
                      </p>
                      <p className="truncate text-xs text-[#645378]">
                        {pod.hostName} · {pod.topic}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasPlayableSource(pod) && (
                      <button
                        type="button"
                        onClick={() => playPodcast(pod)}
                        className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#2D1B3D]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Nghe thử
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleApprovePodcast(pod, 'approved')}
                      className="neu-btn-primary inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Duyệt công khai
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApprovePodcast(pod, 'rejected')}
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-rose-600"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Từ chối
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. FULL SONG CRUD + AUDIO REPLACEMENT */}
      {section === 'songs' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <input
                type="search"
                value={songQuery}
                onChange={(e) => setSongQuery(e.target.value)}
                placeholder="Tìm tên bài hát, nghệ sĩ, album..."
                className="neu-input h-11 w-full max-w-sm rounded-2xl px-4 text-xs text-[#2D1B3D]"
              />
              <select
                value={songStatusFilter}
                onChange={(e) =>
                  setSongStatusFilter(e.target.value as 'all' | 'public' | 'private' | 'pending')
                }
                className="neu-input h-11 rounded-2xl px-3 text-xs font-semibold text-[#2D1B3D]"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="public">Đang công khai</option>
                <option value="private">Riêng tư</option>
                <option value="pending">Chờ duyệt</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowNewSongUpload((v) => !v)}
              className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              {showNewSongUpload ? 'Ẩn biểu mẫu tải nhạc' : 'Tải bài hát mới'}
            </button>
          </div>

          {showNewSongUpload && (
            <UploadStudio
              user={user}
              albums={albums}
              onOpenAuth={onOpenAuth}
              onSongCreated={(s, a) => {
                onSongCreated(s, a);
                setShowNewSongUpload(false);
              }}
            />
          )}

          {/* Edit Song Drawer / Panel */}
          {editingSong && (
            <form
              onSubmit={handleSaveSongEdit}
              className="space-y-4 rounded-[32px] p-6 sm:p-8 neu-extruded"
            >
              <div className="flex items-center justify-between pb-2">
                <h3 className="font-display text-lg font-extrabold text-[#2D1B3D]">
                  Chỉnh sửa bài hát: {editingSong.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingSong(null)}
                  className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Tên bài hát *</label>
                  <input
                    type="text"
                    required
                    value={sTitle}
                    onChange={(e) => setSTitle(e.target.value)}
                    className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Nghệ sĩ *</label>
                  <input
                    type="text"
                    required
                    value={sArtist}
                    onChange={(e) => setSArtist(e.target.value)}
                    className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Album</label>
                  <select
                    value={sAlbumId}
                    onChange={(e) => setSAlbumId(e.target.value)}
                    className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                  >
                    <option value="">Không thuộc album</option>
                    {albums.map((al) => (
                      <option key={al.id} value={al.id}>
                        {al.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1B3D]">Thể loại</label>
                    <select
                      value={sGenre}
                      onChange={(e) => setSGenre(e.target.value as Genre)}
                      className="neu-input mt-1.5 h-10 w-full rounded-xl px-2 text-[11px] text-[#2D1B3D]"
                    >
                      {GENRES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1B3D]">Tâm trạng</label>
                    <select
                      value={sMood}
                      onChange={(e) => setSMood(e.target.value as Mood)}
                      className="neu-input mt-1.5 h-10 w-full rounded-xl px-2 text-[11px] text-[#2D1B3D]"
                    >
                      {MOODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1B3D]">BPM</label>
                    <input
                      type="number"
                      min={45}
                      max={220}
                      placeholder="Tuỳ chọn"
                      value={sBpm}
                      onChange={(e) => setSBpm(e.target.value)}
                      className="neu-input mt-1.5 h-10 w-full rounded-xl px-2.5 text-xs text-[#2D1B3D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1B3D]">
                    Trạng thái công khai
                  </label>
                  <select
                    value={sVisibility}
                    onChange={(e) => setSVisibility(e.target.value as ContentVisibility)}
                    className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                  >
                    <option value="public">Công khai</option>
                    <option value="private">Riêng tư</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1B3D]">
                    Trạng thái kiểm duyệt
                  </label>
                  <select
                    value={sApproval}
                    onChange={(e) =>
                      setSApproval(e.target.value as 'approved' | 'pending' | 'rejected')
                    }
                    className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                  >
                    <option value="approved">Đã duyệt</option>
                    <option value="pending">Chờ duyệt</option>
                    <option value="rejected">Từ chối</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Ảnh bìa</label>
                  <div className="mt-1.5 flex items-center gap-2.5">
                    <CoverArt
                      src={sCover}
                      alt={sTitle}
                      title={sTitle}
                      size="sm"
                      className="h-10 w-10 shrink-0 rounded-xl"
                    />
                    <input
                      type="text"
                      value={sCover}
                      onChange={(e) => setSCover(e.target.value)}
                      className="neu-input h-10 flex-1 rounded-2xl px-3 text-xs text-[#2D1B3D]"
                    />
                    <input
                      ref={editSongCoverRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleUploadSongEditCover(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSongMedia}
                      onClick={() => editSongCoverRef.current?.click()}
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#6D28D9]"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      Đổi ảnh
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#2D1B3D]">
                    Thay file âm thanh MP3 hoặc link YouTube / SoundCloud
                  </label>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={sSourceUrl}
                      onChange={(e) => setSSourceUrl(e.target.value)}
                      placeholder="/api/uploads/audio/... hoặc link YouTube / SoundCloud"
                      className="neu-input h-10 min-w-[220px] flex-1 rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
                    />
                    <input
                      ref={editSongMp3Ref}
                      type="file"
                      accept=".mp3,audio/mpeg"
                      onChange={(e) => void handleUploadSongReplacementMp3(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingSongMedia}
                      onClick={() => editSongMp3Ref.current?.click()}
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                    >
                      <FileAudio className="h-4 w-4" />
                      {uploadingSongMedia ? 'Đang tải MP3...' : 'Thay tệp MP3'}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Mô tả</label>
                  <textarea
                    rows={2}
                    value={sDesc}
                    onChange={(e) => setSDesc(e.target.value)}
                    className="neu-input mt-1.5 w-full rounded-2xl p-3 text-xs text-[#2D1B3D]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#2D1B3D]">Lời bài hát</label>
                  <textarea
                    rows={4}
                    value={sLyrics}
                    onChange={(e) => setSLyrics(e.target.value)}
                    className="neu-input mt-1.5 w-full rounded-2xl p-3 text-xs text-[#2D1B3D]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSong(null)}
                  className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#645378]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingSong}
                  className="neu-btn-primary h-10 rounded-2xl px-5 text-xs font-bold text-white"
                >
                  {savingSong ? 'Đang lưu...' : 'Lưu thay đổi bài hát'}
                </button>
              </div>
            </form>
          )}

          {/* Song Table List */}
          <div className="rounded-[32px] p-6 neu-extruded space-y-3">
            {filteredSongs.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#645378]">
                Không có bài hát nào phù hợp bộ lọc.
              </p>
            ) : (
              filteredSongs.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl px-4 py-3 neu-extruded-sm sm:flex-row sm:items-center sm:justify-between"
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
                        {s.artistName}
                        {s.albumName ? ` · ${s.albumName}` : ''} · {s.genre} ·{' '}
                        {s.sourceType.toUpperCase()} ·{' '}
                        <span className="font-mono font-semibold text-[#2D1B3D] tabular-nums">
                          {(s.musePlays || 0).toLocaleString('vi-VN')} lượt nghe MUSE
                        </span>{' '}
                        ·{' '}
                        <span className="font-semibold text-[#6D28D9]">
                          {s.visibility === 'private' ? 'Riêng tư' : 'Công khai'}
                        </span>
                        {s.approvalStatus === 'pending' && ' · Chờ duyệt'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasPlayableSource(s) && (
                      <button
                        type="button"
                        onClick={() => playSong(s)}
                        className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#6D28D9]"
                        aria-label={`Phát ${s.title}`}
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleQuickToggleVisibility(s)}
                      className="neu-btn inline-flex h-9 items-center gap-1 rounded-xl px-3 text-[11px] font-bold text-[#2D1B3D]"
                      title="Đổi Công khai / Riêng tư"
                    >
                      {s.visibility === 'private' ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5 text-[#D96AA7]" />
                          Riêng tư
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#8B5CF6]" />
                          Công khai
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditSong(s)}
                      className="neu-btn inline-flex h-9 items-center gap-1 rounded-xl px-3 text-[11px] font-bold text-[#6D28D9]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa / Đổi MP3
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSong(s)}
                      className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-rose-600"
                      aria-label={`Xóa ${s.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 3. ALBUM CRUD */}
      {section === 'albums' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAlbumSubmit}
            className="space-y-4 rounded-[32px] p-6 neu-extruded lg:col-span-5"
          >
            <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
              {editingAlbumId ? 'Chỉnh sửa Album' : 'Tạo Album mới'}
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Tên Album *</label>
              <input
                type="text"
                required
                value={alTitle}
                onChange={(e) => setAlTitle(e.target.value)}
                className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Nghệ sĩ *</label>
              <input
                type="text"
                required
                value={alArtist}
                onChange={(e) => setAlArtist(e.target.value)}
                className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2D1B3D]">Năm phát hành</label>
                <input
                  type="number"
                  value={alYear}
                  onChange={(e) => setAlYear(e.target.value)}
                  className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2D1B3D]">Thể loại</label>
                <input
                  type="text"
                  value={alGenre}
                  onChange={(e) => setAlGenre(e.target.value)}
                  className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Ảnh bìa Album</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={alCover}
                  onChange={(e) => setAlCover(e.target.value)}
                  className="neu-input h-10 flex-1 rounded-2xl px-3 text-xs text-[#2D1B3D]"
                />
                <input
                  ref={albumCoverRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const { url } = await uploadCoverImage(f);
                    setAlCover(url);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => albumCoverRef.current?.click()}
                  className="neu-btn h-10 rounded-2xl px-3 text-xs font-bold text-[#6D28D9]"
                >
                  Ảnh
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Mô tả Album *</label>
              <textarea
                required
                rows={2}
                value={alDesc}
                onChange={(e) => setAlDesc(e.target.value)}
                className="neu-input mt-1.5 w-full rounded-2xl p-3 text-xs text-[#2D1B3D]"
              />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#2D1B3D]">
                Bài hát trong Album ({alSongIds.length})
              </p>
              <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto rounded-2xl p-3 neu-inset">
                {songs.map((s) => {
                  const checked = alSongIds.includes(s.id);
                  return (
                    <label key={s.id} className="flex items-center gap-2 text-xs text-[#2D1B3D]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setAlSongIds((prev) =>
                            checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                          )
                        }
                        className="accent-[#8B5CF6]"
                      />
                      <span className="truncate">
                        {s.title} — {s.artistName}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              {editingAlbumId && (
                <button
                  type="button"
                  onClick={resetAlbumForm}
                  className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#645378]"
                >
                  Hủy
                </button>
              )}
              <button
                type="submit"
                disabled={savingAlbum}
                className="neu-btn-primary h-10 rounded-2xl px-5 text-xs font-bold text-white"
              >
                {savingAlbum ? 'Đang lưu...' : editingAlbumId ? 'Cập nhật Album' : 'Tạo Album'}
              </button>
            </div>
          </form>

          <div className="space-y-3 rounded-[32px] p-6 neu-extruded lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
              Danh sách Album ({albums.length})
            </h2>
            {albums.map((al) => (
              <div
                key={al.id}
                className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 neu-extruded-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <CoverArt
                    src={al.coverUrl}
                    alt={al.title}
                    title={al.title}
                    size="sm"
                    className="h-12 w-12 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#2D1B3D]">{al.title}</p>
                    <p className="truncate text-xs text-[#645378]">
                      {al.artistName} · {al.releaseYear} · {al.songIds.length} bài hát
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditAlbum(al)}
                    className="neu-btn inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold text-[#6D28D9]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAlbum(al)}
                    className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-rose-600"
                    aria-label={`Xóa album ${al.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. PODCAST & AUDIOBOOK CRUD */}
      {section === 'podcasts' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handlePodcastSubmit}
            className="space-y-4 rounded-[32px] p-6 neu-extruded lg:col-span-5"
          >
            <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
              {editingPodId ? 'Chỉnh sửa Podcast / Sách nói' : 'Thêm Podcast / Sách nói'}
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Tiêu đề *</label>
              <input
                type="text"
                required
                value={podTitle}
                onChange={(e) => setPodTitle(e.target.value)}
                className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Host / Tác giả *</label>
              <input
                type="text"
                required
                value={podHost}
                onChange={(e) => setPodHost(e.target.value)}
                className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#2D1B3D]">Loại</label>
                <select
                  value={podCategory}
                  onChange={(e) => setPodCategory(e.target.value as PodcastCategory)}
                  className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                >
                  <option value="Podcast">Podcast</option>
                  <option value="Sách nói">Sách nói</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#2D1B3D]">Hiển thị</label>
                <select
                  value={podVisibility}
                  onChange={(e) => setPodVisibility(e.target.value as ContentVisibility)}
                  className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3 text-xs text-[#2D1B3D]"
                >
                  <option value="public">Công khai</option>
                  <option value="private">Riêng tư</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Chủ đề</label>
              <input
                type="text"
                value={podTopic}
                onChange={(e) => setPodTopic(e.target.value)}
                className="neu-input mt-1.5 h-10 w-full rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">
                Nguồn MP3 hoặc link YouTube / SoundCloud
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={podSourceUrl}
                  onChange={(e) => setPodSourceUrl(e.target.value)}
                  placeholder="Để trống nếu chưa có nguồn phát"
                  className="neu-input h-10 flex-1 rounded-2xl px-3 text-xs text-[#2D1B3D]"
                />
                <input
                  ref={podMp3Ref}
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setUploadingPodMedia(true);
                    try {
                      const { url, durationSec } = await uploadAudioMp3(f);
                      setPodSourceUrl(url);
                      if (durationSec) setPodDuration(durationSec);
                      onToast(`Đã tải MP3 "${f.name}".`);
                    } finally {
                      setUploadingPodMedia(false);
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPodMedia}
                  onClick={() => podMp3Ref.current?.click()}
                  className="neu-btn h-10 rounded-2xl px-3 text-xs font-bold text-[#6D28D9]"
                >
                  MP3
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Ảnh bìa</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={podCover}
                  onChange={(e) => setPodCover(e.target.value)}
                  className="neu-input h-10 flex-1 rounded-2xl px-3 text-xs text-[#2D1B3D]"
                />
                <input
                  ref={podCoverRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    const { url } = await uploadCoverImage(f);
                    setPodCover(url);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => podCoverRef.current?.click()}
                  className="neu-btn h-10 rounded-2xl px-3 text-xs font-bold text-[#6D28D9]"
                >
                  Ảnh
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Mô tả *</label>
              <textarea
                required
                rows={2}
                value={podDesc}
                onChange={(e) => setPodDesc(e.target.value)}
                className="neu-input mt-1.5 w-full rounded-2xl p-3 text-xs text-[#2D1B3D]"
              />
            </div>
            <div className="flex justify-end gap-2">
              {editingPodId && (
                <button
                  type="button"
                  onClick={resetPodcastForm}
                  className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#645378]"
                >
                  Hủy
                </button>
              )}
              <button
                type="submit"
                disabled={savingPod}
                className="neu-btn-primary h-10 rounded-2xl px-5 text-xs font-bold text-white"
              >
                {savingPod ? 'Đang lưu...' : editingPodId ? 'Lưu Podcast' : 'Thêm Podcast'}
              </button>
            </div>
          </form>

          <div className="space-y-3 rounded-[32px] p-6 neu-extruded lg:col-span-7">
            <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
              Danh sách Podcast & Sách nói ({podcasts.length})
            </h2>
            {podcasts.map((pod) => (
              <div
                key={pod.id}
                className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 neu-extruded-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <CoverArt
                    src={pod.coverUrl}
                    alt={pod.title}
                    title={pod.title}
                    size="sm"
                    className="h-12 w-12 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#2D1B3D]">{pod.title}</p>
                    <p className="truncate text-xs text-[#645378]">
                      {pod.category} · {pod.hostName} ·{' '}
                      {hasPlayableSource(pod) ? pod.sourceType.toUpperCase() : 'Chưa có nguồn phát'} ·{' '}
                      <span className="font-mono font-semibold text-[#2D1B3D] tabular-nums">
                        {(pod.musePlays || 0).toLocaleString('vi-VN')} lượt nghe MUSE
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditPodcast(pod)}
                    className="neu-btn inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold text-[#6D28D9]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeletePodcast(pod)}
                    className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-rose-600"
                    aria-label={`Xóa ${pod.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. ADMIN ANALYTICS & MEMBER RBAC */}
      {section === 'stats' && (
        <AdminStatsPanel
          refreshTrigger={
            songs.reduce((acc, s) => acc + (s.musePlays || 0), songs.length) +
            podcasts.reduce((acc, p) => acc + (p.musePlays || 0), podcasts.length) +
            albums.length
          }
          currentUserId={user.id}
          onMemberRoleUpdated={onMemberRoleUpdated}
        />
      )}
    </div>
  );
};
