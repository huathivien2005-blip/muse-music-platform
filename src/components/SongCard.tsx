import React, { useState } from 'react';
import { FileText, Heart, ListMusic, ListPlus, Pause, Play, Star } from 'lucide-react';
import type { Playlist, Song } from '../types';
import { CoverArt } from './CoverArt';
import { formatDuration, hasPlayableSource } from '../utils/embedParser';
import { usePlayer } from '../context/PlayerContext';

interface SongCardProps {
  song: Song;
  isFavorite: boolean;
  onToggleFavorite: (songId: string) => void;
  onSelectSong: (song: Song) => void;
  onSelectArtist?: (artistName: string) => void;
  onSelectAlbum?: (albumId: string) => void;
  userPlaylists?: Playlist[];
  onAddToPlaylist?: (song: Song, playlistId: string) => void;
  queueContext?: Song[];
  layout?: 'grid' | 'row';
  index?: number;
  ratingSummary?: { avg: number; count: number };
}

export const SongCard: React.FC<SongCardProps> = ({
  song,
  isFavorite,
  onToggleFavorite,
  onSelectSong,
  onSelectArtist,
  onSelectAlbum,
  userPlaylists = [],
  onAddToPlaylist,
  queueContext,
  layout = 'grid',
  index,
  ratingSummary,
}) => {
  const { currentSong, isPlaying, playSong, togglePlay, addToQueue } = usePlayer();
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);

  const playable = hasPlayableSource(song);
  const isCurrent = currentSong?.id === song.id;
  const isActivelyPlaying = isCurrent && isPlaying;

  const handlePlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!playable) return;
    if (isCurrent) {
      togglePlay();
    } else {
      playSong(song, queueContext);
    }
  };

  if (layout === 'row') {
    return (
      <div
        className={`relative group flex items-center gap-4 rounded-2xl px-4 py-3 transition-all duration-300 ease-out ${
          isCurrent
            ? 'neu-inset ring-2 ring-[#8B5CF6]/45'
            : 'neu-extruded-sm neu-extruded-hover'
        }`}
      >
        {typeof index === 'number' && (
          <span className="w-6 text-right font-mono text-xs font-semibold text-[#645378] tabular-nums shrink-0">
            {String(index + 1).padStart(2, '0')}
          </span>
        )}

        {playable ? (
          <button
            type="button"
            onClick={handlePlayClick}
            className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            aria-label={isActivelyPlaying ? `Tạm dừng ${song.title}` : `Phát ${song.title}`}
          >
            <div className="relative h-full w-full overflow-hidden rounded-[10px]">
              <CoverArt
                src={song.coverUrl}
                alt={`Ảnh bìa ${song.title}`}
                title={song.title}
                size="sm"
                className="h-full w-full"
              />
              <div
                className={`absolute inset-0 flex items-center justify-center bg-[#2D1B3D]/45 transition-opacity ${
                  isActivelyPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                {isActivelyPlaying ? (
                  <Pause className="h-4 w-4 text-white" />
                ) : (
                  <Play className="h-4 w-4 text-white fill-white" />
                )}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSelectSong(song)}
            className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm"
            aria-label={`Xem chi tiết ${song.title}`}
          >
            <CoverArt
              src={song.coverUrl}
              alt={`Ảnh bìa ${song.title}`}
              title={song.title}
              size="sm"
              className="h-full w-full rounded-[10px]"
            />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectSong(song)}
              className={`truncate text-left text-sm font-bold hover:underline focus-visible:outline-none ${
                isCurrent ? 'text-[#6D28D9]' : 'text-[#2D1B3D]'
              }`}
            >
              {song.title}
            </button>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#645378]">
            <button
              type="button"
              onClick={() => onSelectArtist?.(song.artistName)}
              className="truncate hover:text-[#6D28D9] transition-colors"
            >
              {song.artistName}
            </button>
            {song.albumName && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => song.albumId && onSelectAlbum?.(song.albumId)}
                  className="truncate hover:text-[#6D28D9] transition-colors"
                >
                  {song.albumName}
                </button>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{song.genre}</span>
            {song.bpm && song.bpm > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{song.bpm} BPM</span>
              </>
            )}
            {song.isOriginalGroupWork && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#6D28D9]">Sáng tác gốc nhóm</span>
              </>
            )}
            {ratingSummary && ratingSummary.count > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-mono text-[#2D1B3D] tabular-nums">
                  <Star className="h-3 w-3 fill-[#F0A6CA] text-[#D96AA7]" />
                  {ratingSummary.avg.toFixed(1)}
                  <span className="text-[#645378]">({ratingSummary.count})</span>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="hidden sm:block font-mono text-xs text-[#645378] tabular-nums shrink-0">
          {formatDuration(song.durationSec)}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onSelectSong(song)}
            className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-[#6D28D9]"
            title="Xem lời bài hát và thông tin"
            aria-label={`Xem chi tiết ${song.title}`}
          >
            <FileText className="h-4 w-4" />
          </button>
          {userPlaylists.length > 0 && onAddToPlaylist && (
            <button
              type="button"
              onClick={() => setPlaylistPickerOpen((v) => !v)}
              className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-[#6D28D9]"
              title="Thêm vào playlist cá nhân"
              aria-label={`Thêm ${song.title} vào playlist cá nhân`}
            >
              <ListMusic className="h-4 w-4" />
            </button>
          )}
          {playable && (
            <button
              type="button"
              onClick={() => addToQueue(song)}
              className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378] hover:text-[#6D28D9]"
              title="Thêm vào hàng đợi"
              aria-label={`Thêm ${song.title} vào hàng đợi`}
            >
              <ListPlus className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFavorite(song.id)}
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-300 ${
              isFavorite
                ? 'neu-inset-sm text-[#D96AA7]'
                : 'neu-btn text-[#645378] hover:text-[#D96AA7]'
            }`}
            title={isFavorite ? 'Bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}
            aria-label={isFavorite ? `Bỏ thích ${song.title}` : `Yêu thích ${song.title}`}
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-[#F0A6CA] text-[#D96AA7]' : ''}`} />
          </button>
        </div>

        {playlistPickerOpen && userPlaylists.length > 0 && onAddToPlaylist && (
          <div className="absolute top-full right-4 z-30 mt-2 w-60 rounded-2xl p-3 neu-extruded">
            <p className="mb-2 text-[11px] font-bold text-[#6D28D9]">Thêm vào playlist:</p>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onAddToPlaylist(song, pl.id);
                    setPlaylistPickerOpen(false);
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
    );
  }

  return (
    <article
      className={`relative group flex flex-col rounded-[32px] p-4 transition-all duration-300 ease-out ${
        isCurrent
          ? 'neu-inset ring-2 ring-[#8B5CF6]/45'
          : 'neu-extruded neu-extruded-hover'
      }`}
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl p-1.5 neu-inset-sm">
        <div className="relative h-full w-full overflow-hidden rounded-xl">
          <CoverArt
            src={song.coverUrl}
            alt={`Ảnh bìa ${song.title}`}
            title={song.title}
            artist={song.artistName}
            className="h-full w-full"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2D1B3D]/55 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
          {playable && (
            <button
              type="button"
              onClick={handlePlayClick}
              className={`neu-btn-primary absolute right-3 bottom-3 flex h-11 w-11 items-center justify-center rounded-full text-white ${
                isActivelyPlaying
                  ? 'opacity-100'
                  : 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100'
              }`}
              aria-label={isActivelyPlaying ? `Tạm dừng ${song.title}` : `Phát ${song.title}`}
            >
              {isActivelyPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 fill-white ml-0.5" />
              )}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between pt-4 px-1">
        <div>
          {song.isOriginalGroupWork && (
            <p className="mb-1 text-[11px] font-bold text-[#6D28D9]">
              Sáng tác gốc · Nhóm MUSE
            </p>
          )}
          <button
            type="button"
            onClick={() => onSelectSong(song)}
            className="line-clamp-1 text-left font-display text-base font-bold text-[#2D1B3D] hover:text-[#6D28D9] transition-colors"
          >
            {song.title}
          </button>
          <button
            type="button"
            onClick={() => onSelectArtist?.(song.artistName)}
            className="mt-0.5 block truncate text-xs font-medium text-[#645378] hover:text-[#6D28D9] transition-colors"
          >
            {song.artistName}
          </button>
        </div>

        <div className="mt-3">
          <div className="neu-divider mb-3" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 truncate text-[11px] text-[#645378]">
              <span>{song.genre}</span>
              {song.bpm && song.bpm > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{song.bpm} BPM</span>
                </>
              )}
              {ratingSummary && ratingSummary.count > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 font-mono text-[#2D1B3D] tabular-nums">
                    <Star className="h-3 w-3 fill-[#F0A6CA] text-[#D96AA7]" />
                    {ratingSummary.avg.toFixed(1)}
                    <span className="text-[#645378]">({ratingSummary.count})</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {userPlaylists.length > 0 && onAddToPlaylist && (
                <button
                  type="button"
                  onClick={() => setPlaylistPickerOpen((v) => !v)}
                  className="neu-btn flex h-8 w-8 items-center justify-center rounded-xl text-[#645378] hover:text-[#6D28D9]"
                  title="Thêm vào playlist cá nhân"
                  aria-label={`Thêm ${song.title} vào playlist`}
                >
                  <ListMusic className="h-4 w-4" />
                </button>
              )}
              {playable && (
                <button
                  type="button"
                  onClick={() => addToQueue(song)}
                  className="neu-btn flex h-8 w-8 items-center justify-center rounded-xl text-[#645378] hover:text-[#6D28D9]"
                  title="Thêm vào hàng đợi"
                  aria-label={`Thêm ${song.title} vào hàng đợi`}
                >
                  <ListPlus className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleFavorite(song.id)}
                className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-300 ${
                  isFavorite
                    ? 'neu-inset-sm text-[#D96AA7]'
                    : 'neu-btn text-[#645378] hover:text-[#D96AA7]'
                }`}
                title={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                aria-label={isFavorite ? `Bỏ thích ${song.title}` : `Yêu thích ${song.title}`}
              >
                <Heart className={`h-4 w-4 ${isFavorite ? 'fill-[#F0A6CA] text-[#D96AA7]' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {playlistPickerOpen && userPlaylists.length > 0 && onAddToPlaylist && (
        <div className="absolute right-4 bottom-16 z-30 w-56 rounded-2xl p-3 neu-extruded">
          <p className="mb-2 text-[11px] font-bold text-[#6D28D9]">Thêm vào playlist:</p>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {userPlaylists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  onAddToPlaylist(song, pl.id);
                  setPlaylistPickerOpen(false);
                }}
                className="block w-full truncate rounded-xl px-2.5 py-1.5 text-left text-xs font-semibold text-[#2D1B3D] hover:bg-[#F8C8DC]/40"
              >
                {pl.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
};
