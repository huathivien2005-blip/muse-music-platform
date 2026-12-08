import React, { useState } from 'react';
import { Clock, Heart, ListMusic, Play, Plus, Trash2, Upload } from 'lucide-react';
import type { ListenHistoryEntry, Playlist, Podcast, Song, User } from '../types';
import { clearListenHistory } from '../services/api';
import { hasPlayableSource } from '../utils/embedParser';
import { CoverArt } from './CoverArt';
import { SongCard } from './SongCard';
import { usePlayer } from '../context/PlayerContext';

interface LibraryPageProps {
  user: User | null;
  songs: Song[];
  podcasts: Podcast[];
  favoriteSongs: Song[];
  userPlaylists: Playlist[];
  listenHistory: ListenHistoryEntry[];
  onToggleFavorite: (songId: string) => void;
  onSelectSong: (song: Song) => void;
  onSelectArtistByName: (artistName: string) => void;
  onSelectAlbum: (albumId: string) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenDiscover: () => void;
  onOpenProfileUpload: () => void;
  onOpenAuth: () => void;
  onHistoryCleared: () => void;
  onAddToPlaylist: (song: Song, playlistId: string) => void;
  songRatingMap: Map<string, { avg: number; count: number }>;
}

export const LibraryPage: React.FC<LibraryPageProps> = ({
  user,
  songs,
  podcasts,
  favoriteSongs,
  userPlaylists,
  listenHistory,
  onToggleFavorite,
  onSelectSong,
  onSelectArtistByName,
  onSelectAlbum,
  onOpenPlaylist,
  onOpenDiscover,
  onOpenProfileUpload,
  onOpenAuth,
  onHistoryCleared,
  onAddToPlaylist,
  songRatingMap,
}) => {
  const { playSong, playPodcast } = usePlayer();
  const [section, setSection] = useState<'favorites' | 'playlists' | 'history'>('favorites');
  const [clearingHistory, setClearingHistory] = useState(false);

  const handlePlayHistoryEntry = (entry: ListenHistoryEntry) => {
    if (entry.itemType === 'podcast') {
      const pod = podcasts.find((p) => p.id === entry.itemId);
      if (pod && hasPlayableSource(pod)) {
        playPodcast(pod);
      }
      return;
    }
    const song = songs.find((s) => s.id === entry.itemId);
    if (song && hasPlayableSource(song)) {
      playSong(song);
    }
  };

  const handleClearHistory = async () => {
    setClearingHistory(true);
    try {
      await clearListenHistory();
      onHistoryCleared();
    } finally {
      setClearingHistory(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Thư viện cá nhân
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            {user
              ? `Bài hát yêu thích, playlist cá nhân và lịch sử nghe của ${user.displayName}.`
              : 'Đăng nhập để đồng bộ bài hát yêu thích, playlist cá nhân và lịch sử nghe theo tài khoản.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {user ? (
            <button
              type="button"
              onClick={onOpenProfileUpload}
              className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
            >
              <Upload className="h-3.5 w-3.5" />
              Gửi bài hát mới
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="neu-btn-primary h-11 rounded-2xl px-5 text-xs font-bold text-white"
            >
              Đăng nhập tài khoản
            </button>
          )}
        </div>
      </div>

      {/* Section Switcher */}
      <div className="inline-flex flex-wrap gap-1.5 rounded-2xl p-1.5 neu-inset">
        {[
          { id: 'favorites', label: `Bài hát yêu thích (${favoriteSongs.length})`, icon: Heart },
          { id: 'playlists', label: `Playlist cá nhân (${userPlaylists.length})`, icon: ListMusic },
          { id: 'history', label: `Lịch sử nghe (${listenHistory.length})`, icon: Clock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as 'favorites' | 'playlists' | 'history')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all duration-300 ${
                active
                  ? 'neu-extruded-sm text-[#6D28D9]'
                  : 'text-[#645378] hover:text-[#2D1B3D]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="neu-divider" />

      {section === 'favorites' && (
        <div className="space-y-4">
          {favoriteSongs.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const playable = favoriteSongs.filter((s) => hasPlayableSource(s));
                  if (playable[0]) playSong(playable[0], playable);
                }}
                className="neu-btn-primary inline-flex h-10 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-white"
              >
                <Play className="h-3.5 w-3.5 fill-white" />
                Phát tất cả ({favoriteSongs.length})
              </button>
            </div>
          )}

          {favoriteSongs.length === 0 ? (
            <div className="rounded-[32px] p-12 text-center neu-extruded">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl neu-inset-deep animate-float">
                <Heart className="h-8 w-8 text-[#D96AA7]" />
              </div>
              <h2 className="mt-5 font-display text-lg font-extrabold text-[#2D1B3D]">
                Chưa có bài hát yêu thích
              </h2>
              <p className="mt-1.5 text-sm text-[#645378]">
                Nhấn biểu tượng trái tim trên bất kỳ bài hát nào để lưu vào thư viện cá nhân.
              </p>
              <button
                type="button"
                onClick={onOpenDiscover}
                className="neu-btn-primary mt-6 h-11 rounded-2xl px-6 text-xs font-bold text-white"
              >
                Khám phá kho nhạc
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {favoriteSongs.map((song, idx) => (
                <SongCard
                  key={song.id}
                  song={song}
                  index={idx}
                  layout="row"
                  isFavorite={true}
                  onToggleFavorite={onToggleFavorite}
                  onSelectSong={onSelectSong}
                  onSelectArtist={onSelectArtistByName}
                  onSelectAlbum={onSelectAlbum}
                  userPlaylists={userPlaylists}
                  onAddToPlaylist={onAddToPlaylist}
                  queueContext={favoriteSongs}
                  ratingSummary={songRatingMap.get(song.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'playlists' && (
        <div className="space-y-6">
          {!user ? (
            <div className="rounded-[32px] p-12 text-center neu-extruded">
              <p className="font-display text-lg font-bold text-[#2D1B3D]">
                Đăng nhập để tạo và lưu playlist theo tài khoản
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="neu-btn-primary mt-5 h-11 rounded-2xl px-6 text-xs font-bold text-white"
              >
                Đăng nhập ngay
              </button>
            </div>
          ) : userPlaylists.length === 0 ? (
            <div className="rounded-[32px] p-12 text-center neu-extruded">
              <ListMusic className="mx-auto h-10 w-10 text-[#8B5CF6]" />
              <p className="mt-3 font-display text-lg font-bold text-[#2D1B3D]">
                Bạn chưa tạo playlist cá nhân nào
              </p>
              <button
                type="button"
                onClick={() => onOpenPlaylist('')}
                className="neu-btn-primary mt-5 inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                Tạo playlist đầu tiên
              </button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onOpenPlaylist(pl.id)}
                  className="flex flex-col rounded-[32px] p-4 text-left neu-extruded neu-extruded-hover"
                >
                  <div className="aspect-square w-full overflow-hidden rounded-2xl p-1.5 neu-inset-sm">
                    <CoverArt
                      src={pl.coverUrl}
                      alt={pl.title}
                      title={pl.title}
                      className="h-full w-full rounded-xl"
                    />
                  </div>
                  <div className="pt-4 px-1">
                    <p className="text-[11px] font-bold text-[#6D28D9]">
                      {pl.visibility === 'private' ? 'Riêng tư' : 'Công khai'} · {pl.songIds.length} bài
                    </p>
                    <h2 className="mt-1 truncate font-display text-base font-bold text-[#2D1B3D]">
                      {pl.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs text-[#645378]">{pl.description}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'history' && (
        <div className="space-y-4">
          {listenHistory.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => void handleClearHistory()}
                className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa lịch sử nghe
              </button>
            </div>
          )}

          {listenHistory.length === 0 ? (
            <div className="rounded-[32px] p-12 text-center neu-inset-deep">
              <Clock className="mx-auto h-10 w-10 text-[#8B5CF6]" />
              <p className="mt-3 font-display text-base font-bold text-[#2D1B3D]">
                Lịch sử nghe đang trống
              </p>
              <p className="mt-1 text-xs text-[#645378]">
                Các bài hát và podcast bạn nghe gần đây sẽ tự động lưu tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {listenHistory.map((entry) => {
                const targetSong =
                  entry.itemType === 'song' ? songs.find((s) => s.id === entry.itemId) : null;
                const targetPod =
                  entry.itemType === 'podcast'
                    ? podcasts.find((p) => p.id === entry.itemId)
                    : null;
                const canPlay = Boolean(
                  (targetSong && hasPlayableSource(targetSong)) ||
                    (targetPod && hasPlayableSource(targetPod))
                );
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-4 rounded-2xl px-4 py-3 neu-extruded-sm"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <CoverArt
                        src={entry.coverUrl}
                        alt={entry.title}
                        title={entry.title}
                        size="sm"
                        className="h-11 w-11 shrink-0 rounded-xl"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#2D1B3D]">{entry.title}</p>
                        <p className="truncate text-xs text-[#645378]">
                          {entry.artistName} ·{' '}
                          {entry.itemType === 'podcast' ? 'Podcast / Sách nói' : 'Bài hát'}
                        </p>
                      </div>
                    </div>
                    {canPlay && (
                      <button
                        type="button"
                        onClick={() => handlePlayHistoryEntry(entry)}
                        className="neu-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                        aria-label={`Phát lại ${entry.title}`}
                      >
                        <Play className="h-3.5 w-3.5 fill-white ml-0.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
