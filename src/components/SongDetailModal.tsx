import React, { useEffect, useState } from 'react';
import { ExternalLink, Heart, ListMusic, ListPlus, Play, X } from 'lucide-react';
import type { Playlist, ReviewItem, Song, User } from '../types';
import { CoverArt } from './CoverArt';
import { ReviewSection } from './ReviewSection';
import { formatDuration, hasPlayableSource } from '../utils/embedParser';
import { usePlayer } from '../context/PlayerContext';

interface SongDetailModalProps {
  song: Song | null;
  isFavorite: boolean;
  reviews: ReviewItem[];
  user: User | null;
  userPlaylists?: Playlist[];
  onAddToPlaylist?: (song: Song, playlistId: string) => void;
  onClose: () => void;
  onToggleFavorite: (songId: string) => void;
  onSelectArtist: (artistName: string) => void;
  onSelectAlbum?: (albumId: string) => void;
  onOpenAuth: () => void;
  onReviewCreated: (review: ReviewItem) => void;
  onReviewDeleted: (reviewId: string) => void;
}

export const SongDetailModal: React.FC<SongDetailModalProps> = ({
  song,
  isFavorite,
  reviews,
  user,
  userPlaylists = [],
  onAddToPlaylist,
  onClose,
  onToggleFavorite,
  onSelectArtist,
  onSelectAlbum,
  onOpenAuth,
  onReviewCreated,
  onReviewDeleted,
}) => {
  const { playSong, addToQueue } = usePlayer();
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);

  useEffect(() => {
    setShowPlaylistPicker(false);
  }, [song]);

  if (!song) return null;

  const playable = hasPlayableSource(song);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1B3D]/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết bài hát ${song.title}`}
      onClick={onClose}
    >
      <div
        className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-[32px] p-7 neu-extruded"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="neu-btn absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-2xl text-[#645378] hover:text-[#2D1B3D]"
          aria-label="Đóng chi tiết bài hát"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="h-40 w-40 shrink-0 overflow-hidden rounded-3xl p-2 neu-inset-deep">
            <CoverArt
              src={song.coverUrl}
              alt={`Ảnh bìa ${song.title}`}
              title={song.title}
              artist={song.artistName}
              className="h-full w-full rounded-2xl"
            />
          </div>

          <div className="min-w-0 flex-1 pr-10">
            {song.isOriginalGroupWork && (
              <p className="mb-1 text-xs font-bold text-[#6D28D9]">
                Nội dung âm nhạc gốc · Thành viên nhóm MUSE
              </p>
            )}
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
              {song.title}
            </h2>
            <button
              type="button"
              onClick={() => {
                onSelectArtist(song.artistName);
                onClose();
              }}
              className="mt-1 text-sm font-bold text-[#6D28D9] hover:underline"
            >
              {song.artistName}
            </button>

            {song.albumName && (
              <p className="mt-0.5 text-xs text-[#645378]">
                Album:{' '}
                <button
                  type="button"
                  onClick={() => {
                    if (song.albumId) {
                      onSelectAlbum?.(song.albumId);
                      onClose();
                    }
                  }}
                  className="font-semibold text-[#2D1B3D] hover:text-[#6D28D9] hover:underline"
                >
                  {song.albumName}
                </button>
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#645378]">
              <span>{song.genre}</span>
              <span aria-hidden="true">·</span>
              <span>{song.mood}</span>
              {song.bpm && song.bpm > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{song.bpm} BPM</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatDuration(song.durationSec)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {song.plays.toLocaleString('vi-VN')} lượt nghe
              </span>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#645378]">{song.description}</p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {playable ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      playSong(song);
                      onClose();
                    }}
                    className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    Nghe nhạc
                  </button>
                  <button
                    type="button"
                    onClick={() => addToQueue(song)}
                    className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-semibold text-[#2D1B3D] hover:text-[#6D28D9] whitespace-nowrap"
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                    Thêm vào hàng đợi
                  </button>
                </>
              ) : (
                <span className="rounded-2xl px-4 py-2.5 text-xs font-semibold text-[#645378] neu-inset">
                  Chưa có nguồn âm thanh thực tế
                </span>
              )}

              <button
                type="button"
                onClick={() => onToggleFavorite(song.id)}
                className={`inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                  isFavorite
                    ? 'neu-inset text-[#D96AA7]'
                    : 'neu-btn text-[#2D1B3D] hover:text-[#D96AA7]'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${isFavorite ? 'fill-[#F0A6CA] text-[#D96AA7]' : ''}`}
                />
                {isFavorite ? 'Đã thích' : 'Yêu thích'}
              </button>

              {userPlaylists.length > 0 && onAddToPlaylist && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowPlaylistPicker((v) => !v)}
                    className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-semibold text-[#6D28D9] whitespace-nowrap"
                  >
                    <ListMusic className="h-3.5 w-3.5" />
                    Thêm vào playlist
                  </button>
                  {showPlaylistPicker && (
                    <div className="absolute left-0 top-full z-20 mt-2 w-56 rounded-2xl p-3 neu-extruded">
                      <p className="mb-1.5 text-[11px] font-bold text-[#6D28D9]">Chọn playlist:</p>
                      <div className="max-h-40 space-y-1 overflow-y-auto">
                        {userPlaylists.map((pl) => (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => {
                              onAddToPlaylist(song, pl.id);
                              setShowPlaylistPicker(false);
                            }}
                            className="block w-full truncate rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-[#2D1B3D] hover:bg-[#F8C8DC]/40"
                          >
                            {pl.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {song.sourceUrl && song.sourceUrl.startsWith('http') && (
                <a
                  href={song.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-semibold text-[#645378] hover:text-[#2D1B3D] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Nguồn gốc
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Lyrics Section */}
        <div className="mt-6 pt-5">
          <div className="neu-divider mb-5" />
          <h3 className="font-display text-base font-bold text-[#2D1B3D]">Lời bài hát</h3>
          {song.lyrics ? (
            <pre className="mt-3 whitespace-pre-wrap rounded-2xl p-5 font-sans text-sm leading-7 text-[#2D1B3D] neu-inset">
              {song.lyrics}
            </pre>
          ) : (
            <p className="mt-2 text-sm text-[#645378]">Bài hát này chưa có lời được cập nhật.</p>
          )}
        </div>

        {/* Song Ratings & Comments */}
        <ReviewSection
          mode="song"
          targetId={song.id}
          reviews={reviews}
          user={user}
          onOpenAuth={onOpenAuth}
          onReviewCreated={onReviewCreated}
          onReviewDeleted={onReviewDeleted}
        />
      </div>
    </div>
  );
};
