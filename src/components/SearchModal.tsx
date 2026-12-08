import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Disc, Disc3, Mic, Play, Search, UserRound, X } from 'lucide-react';
import type { Album, Artist, Playlist, Podcast, Song } from '../types';
import { searchCatalog } from '../utils/searchUtils';
import { hasPlayableSource } from '../utils/embedParser';
import { CoverArt } from './CoverArt';
import { usePlayer } from '../context/PlayerContext';

interface SearchModalProps {
  isOpen: boolean;
  songs: Song[];
  artists: Artist[];
  playlists: Playlist[];
  albums?: Album[];
  podcasts?: Podcast[];
  onClose: () => void;
  onSelectSong: (song: Song) => void;
  onSelectArtist: (artistId: string) => void;
  onSelectAlbum?: (albumId: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectPodcast?: (podcastId: string) => void;
  onOpenSearchPage: (query: string) => void;
}

type SearchScope = 'all' | 'songs' | 'artists' | 'albums' | 'playlists' | 'podcasts';

const QUICK_SUGGESTIONS = [
  'Ngọt',
  'Vũ.',
  'Cá Hồi Hoang',
  'Indie Pop',
  'Nhạc Sinh Viên',
  'Podcast',
  'Sách nói',
];

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  songs,
  artists,
  playlists,
  albums = [],
  podcasts = [],
  onClose,
  onSelectSong,
  onSelectArtist,
  onSelectAlbum,
  onSelectPlaylist,
  onSelectPodcast,
  onOpenSearchPage,
}) => {
  const { playSong } = usePlayer();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const results = useMemo(
    () => searchCatalog(query, songs, artists, playlists, albums, podcasts),
    [query, songs, artists, playlists, albums, podcasts]
  );

  if (!isOpen) return null;

  const hasQuery = query.trim().length > 0;
  const totalCount =
    results.songs.length +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.podcasts.length;

  const showArtists = scope === 'all' || scope === 'artists';
  const showSongs = scope === 'all' || scope === 'songs';
  const showAlbums = scope === 'all' || scope === 'albums';
  const showPlaylists = scope === 'all' || scope === 'playlists';
  const showPodcasts = scope === 'all' || scope === 'podcasts';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#2D1B3D]/40 px-4 pt-12 pb-6 backdrop-blur-sm sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm trên MUSE"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-[32px] p-5 neu-extruded"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 pb-4">
          <div className="neu-input flex flex-1 items-center gap-3 rounded-2xl px-4 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm bài hát, nghệ sĩ, album, playlist, podcast..."
              className="min-w-0 flex-1 bg-transparent text-sm text-[#2D1B3D] placeholder-[#9582AB] focus:outline-none"
            />
            {hasQuery && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-[#645378] hover:text-[#6D28D9]"
              >
                Xóa
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="neu-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[#645378] hover:text-[#2D1B3D]"
            aria-label="Đóng tìm kiếm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Filter Tabs */}
        <div className="flex items-center justify-between gap-3 rounded-2xl p-2 neu-inset">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `Tất cả${hasQuery ? ` (${totalCount})` : ''}` },
              { id: 'songs', label: `Bài hát${hasQuery ? ` (${results.songs.length})` : ''}` },
              { id: 'artists', label: `Nghệ sĩ${hasQuery ? ` (${results.artists.length})` : ''}` },
              { id: 'albums', label: `Album${hasQuery ? ` (${results.albums.length})` : ''}` },
              { id: 'playlists', label: `Playlist${hasQuery ? ` (${results.playlists.length})` : ''}` },
              { id: 'podcasts', label: `Podcast${hasQuery ? ` (${results.podcasts.length})` : ''}` },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScope(item.id as SearchScope)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                  scope === item.id
                    ? 'neu-extruded-sm text-[#6D28D9]'
                    : 'text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Results Body */}
        <div className="mt-4 flex-1 overflow-y-auto pr-1 space-y-5">
          {!hasQuery ? (
            <div className="space-y-5 py-1">
              <div>
                <p className="text-xs font-bold text-[#2D1B3D]">Gợi ý tìm kiếm nhanh</p>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {QUICK_SUGGESTIONS.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setQuery(term)}
                      className="neu-btn rounded-2xl px-3.5 py-2 text-xs font-semibold text-[#2D1B3D] hover:text-[#6D28D9]"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>

              <div className="neu-divider" />

              <div>
                <p className="text-xs font-bold text-[#2D1B3D]">Nghệ sĩ nổi bật trên MUSE</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {artists.slice(0, 4).map((artist) => (
                    <button
                      key={artist.id}
                      type="button"
                      onClick={() => {
                        onSelectArtist(artist.id);
                        onClose();
                      }}
                      className="flex items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                        <CoverArt
                          src={artist.avatarUrl}
                          alt={artist.name}
                          title={artist.name}
                          size="sm"
                          className="h-full w-full rounded-[10px]"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#2D1B3D]">{artist.name}</p>
                        <p className="truncate text-[11px] text-[#645378]">{artist.roleLabel}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : totalCount === 0 ? (
            <div className="rounded-3xl p-10 text-center neu-inset-deep">
              <p className="font-display text-base font-bold text-[#2D1B3D]">
                Không tìm thấy kết quả cho "{query.trim()}"
              </p>
              <p className="mt-1 text-xs text-[#645378]">
                Thử tìm theo tên nghệ sĩ, bài hát, album, podcast hoặc từ khóa không dấu.
              </p>
            </div>
          ) : (
            <>
              {/* Matching Artists */}
              {showArtists && results.artists.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
                    <UserRound className="h-3.5 w-3.5" />
                    Nghệ sĩ ({results.artists.length})
                  </h3>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    {results.artists.slice(0, 4).map((artist) => (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() => {
                          onSelectArtist(artist.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                          <CoverArt
                            src={artist.avatarUrl}
                            alt={artist.name}
                            title={artist.name}
                            size="sm"
                            className="h-full w-full rounded-[10px]"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#2D1B3D]">{artist.name}</p>
                          <p className="truncate text-[11px] text-[#645378]">{artist.roleLabel}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Songs */}
              {showSongs && results.songs.length > 0 && (
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#6D28D9]">
                      Bài hát ({results.songs.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSearchPage(query.trim());
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8B5CF6] hover:underline"
                    >
                      Mở trang Tìm kiếm
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {results.songs.slice(0, 8).map((song) => {
                      const playable = hasPlayableSource(song);
                      return (
                        <div
                          key={song.id}
                          className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 neu-extruded-sm neu-extruded-hover"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSong(song);
                              onClose();
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                              <CoverArt
                                src={song.coverUrl}
                                alt={song.title}
                                title={song.title}
                                size="sm"
                                className="h-full w-full rounded-[10px]"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-[#2D1B3D]">
                                {song.title}
                              </p>
                              <p className="truncate text-[11px] text-[#645378]">
                                {song.artistName} · {song.genre}
                                {song.bpm ? ` · ${song.bpm} BPM` : ''}
                              </p>
                            </div>
                          </button>
                          {playable && (
                            <button
                              type="button"
                              onClick={() => {
                                playSong(song, results.songs);
                                onClose();
                              }}
                              className="neu-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
                              aria-label={`Phát ${song.title}`}
                            >
                              <Play className="h-3.5 w-3.5 fill-white ml-0.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Matching Albums */}
              {showAlbums && results.albums.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
                    <Disc className="h-3.5 w-3.5" />
                    Album ({results.albums.length})
                  </h3>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    {results.albums.slice(0, 4).map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          onSelectAlbum?.(al.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                          <CoverArt
                            src={al.coverUrl}
                            alt={al.title}
                            title={al.title}
                            size="sm"
                            className="h-full w-full rounded-[10px]"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#2D1B3D]">{al.title}</p>
                          <p className="truncate text-[11px] text-[#645378]">
                            {al.artistName} · {al.releaseYear}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Playlists */}
              {showPlaylists && results.playlists.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
                    <Disc3 className="h-3.5 w-3.5" />
                    Playlist ({results.playlists.length})
                  </h3>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    {results.playlists.slice(0, 4).map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onSelectPlaylist(pl.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                          <CoverArt
                            src={pl.coverUrl}
                            alt={pl.title}
                            title={pl.title}
                            size="sm"
                            className="h-full w-full rounded-[10px]"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#2D1B3D]">{pl.title}</p>
                          <p className="truncate text-[11px] text-[#645378]">
                            {pl.moodOrGenre} · {pl.songIds.length} bài
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Podcasts */}
              {showPodcasts && results.podcasts.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#6D28D9]">
                    <Mic className="h-3.5 w-3.5" />
                    Podcast & Sách nói ({results.podcasts.length})
                  </h3>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    {results.podcasts.slice(0, 4).map((pod) => (
                      <button
                        key={pod.id}
                        type="button"
                        onClick={() => {
                          onSelectPodcast?.(pod.id);
                          onClose();
                        }}
                        className="flex items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                      >
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm">
                          <CoverArt
                            src={pod.coverUrl}
                            alt={pod.title}
                            title={pod.title}
                            size="sm"
                            className="h-full w-full rounded-[10px]"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#2D1B3D]">{pod.title}</p>
                          <p className="truncate text-[11px] text-[#645378]">
                            {pod.category} · {pod.hostName}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
