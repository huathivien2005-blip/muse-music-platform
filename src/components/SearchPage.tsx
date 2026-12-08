import React, { useMemo, useState } from 'react';
import { Disc, Disc3, Mic, Play, Search, UserRound } from 'lucide-react';
import type { Album, Artist, Playlist, Podcast, Song } from '../types';
import { searchCatalog } from '../utils/searchUtils';
import { formatDuration, hasPlayableSource } from '../utils/embedParser';
import { CoverArt } from './CoverArt';
import { SongCard } from './SongCard';
import { usePlayer } from '../context/PlayerContext';

interface SearchPageProps {
  query: string;
  onQueryChange: (val: string) => void;
  songs: Song[];
  artists: Artist[];
  albums: Album[];
  playlists: Playlist[];
  podcasts: Podcast[];
  favoriteSongIds: string[];
  userPlaylists: Playlist[];
  onToggleFavorite: (songId: string) => void;
  onSelectSong: (song: Song) => void;
  onSelectArtist: (artistId: string) => void;
  onSelectArtistByName: (artistName: string) => void;
  onSelectAlbum: (albumId: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectPodcast: (podcast: Podcast) => void;
  onAddToPlaylist?: (song: Song, playlistId: string) => void;
}

type SearchScope = 'all' | 'songs' | 'artists' | 'albums' | 'playlists' | 'podcasts';

const TRENDING_TERMS = [
  'Ngọt',
  'Vũ.',
  'Cá Hồi Hoang',
  'Indie Pop',
  'Acoustic',
  'Nhạc Sinh Viên',
  'Podcast',
  'Sách nói',
];

export const SearchPage: React.FC<SearchPageProps> = ({
  query,
  onQueryChange,
  songs,
  artists,
  albums,
  playlists,
  podcasts,
  favoriteSongIds,
  userPlaylists,
  onToggleFavorite,
  onSelectSong,
  onSelectArtist,
  onSelectArtistByName,
  onSelectAlbum,
  onSelectPlaylist,
  onSelectPodcast,
  onAddToPlaylist,
}) => {
  const { playPodcast } = usePlayer();
  const [scope, setScope] = useState<SearchScope>('all');

  const results = useMemo(
    () => searchCatalog(query, songs, artists, playlists, albums, podcasts),
    [query, songs, artists, playlists, albums, podcasts]
  );

  const hasQuery = query.trim().length > 0;
  const totalMatches =
    results.songs.length +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.podcasts.length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 pb-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Tìm kiếm trên MUSE
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            Tìm kiếm bài hát, nghệ sĩ, album, playlist và podcast hoặc sách nói theo từ khóa có dấu hoặc không dấu.
          </p>
        </div>
      </div>

      <div className="rounded-[32px] p-5 sm:p-6 neu-extruded space-y-4">
        <div className="neu-input flex items-center gap-3 rounded-2xl px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-[#8B5CF6]" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Nhập tên bài hát, nghệ sĩ, album, podcast hoặc lời bài hát..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[#2D1B3D] placeholder-[#9582AB] focus:outline-none"
          />
          {hasQuery && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              className="neu-btn rounded-xl px-3 py-1.5 text-xs font-bold text-[#6D28D9]"
            >
              Xóa
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-2xl p-1.5 neu-inset">
          {[
            { id: 'all', label: `Tất cả${hasQuery ? ` (${totalMatches})` : ''}` },
            { id: 'songs', label: `Bài hát${hasQuery ? ` (${results.songs.length})` : ''}` },
            { id: 'artists', label: `Nghệ sĩ${hasQuery ? ` (${results.artists.length})` : ''}` },
            { id: 'albums', label: `Album${hasQuery ? ` (${results.albums.length})` : ''}` },
            { id: 'playlists', label: `Playlist${hasQuery ? ` (${results.playlists.length})` : ''}` },
            { id: 'podcasts', label: `Podcast & Sách nói${hasQuery ? ` (${results.podcasts.length})` : ''}` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id as SearchScope)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                scope === tab.id
                  ? 'neu-extruded-sm text-[#6D28D9]'
                  : 'text-[#645378] hover:text-[#2D1B3D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {!hasQuery ? (
        <div className="space-y-8">
          <div className="rounded-[32px] p-6 sm:p-8 neu-extruded">
            <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
              Từ khóa phổ biến
            </h2>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {TRENDING_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onQueryChange(term)}
                  className="neu-btn rounded-2xl px-4 py-2 text-xs font-bold text-[#2D1B3D] hover:text-[#6D28D9]"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-[32px] p-6 neu-extruded">
              <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
                Album nổi bật
              </h2>
              <div className="mt-4 space-y-3">
                {albums.slice(0, 4).map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onSelectAlbum(al.id)}
                    className="flex w-full items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                  >
                    <CoverArt
                      src={al.coverUrl}
                      alt={al.title}
                      title={al.title}
                      size="sm"
                      className="h-12 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#2D1B3D]">{al.title}</p>
                      <p className="truncate text-xs text-[#645378]">
                        {al.artistName} · {al.releaseYear}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-[32px] p-6 neu-extruded">
              <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
                Podcast & Sách nói mới
              </h2>
              <div className="mt-4 space-y-3">
                {podcasts.slice(0, 4).map((pod) => (
                  <button
                    key={pod.id}
                    type="button"
                    onClick={() => onSelectPodcast(pod)}
                    className="flex w-full items-center gap-3 rounded-2xl p-3 text-left neu-extruded-sm neu-extruded-hover"
                  >
                    <CoverArt
                      src={pod.coverUrl}
                      alt={pod.title}
                      title={pod.title}
                      size="sm"
                      className="h-12 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#2D1B3D]">{pod.title}</p>
                      <p className="truncate text-xs text-[#645378]">
                        {pod.category} · {pod.hostName}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : totalMatches === 0 ? (
        <div className="rounded-[32px] p-12 text-center neu-inset-deep">
          <p className="font-display text-lg font-bold text-[#2D1B3D]">
            Không tìm thấy kết quả phù hợp cho "{query.trim()}"
          </p>
          <p className="mt-1.5 text-xs text-[#645378]">
            Thử từ khóa khác hoặc chuyển sang tab Tất cả để mở rộng phạm vi tìm kiếm.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {(scope === 'all' || scope === 'songs') && results.songs.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
                Bài hát ({results.songs.length})
              </h2>
              <div className="space-y-3">
                {results.songs.map((song, idx) => (
                  <SongCard
                    key={song.id}
                    song={song}
                    index={idx}
                    layout="row"
                    isFavorite={favoriteSongIds.includes(song.id)}
                    onToggleFavorite={onToggleFavorite}
                    onSelectSong={onSelectSong}
                    onSelectArtist={onSelectArtistByName}
                    onSelectAlbum={onSelectAlbum}
                    userPlaylists={userPlaylists}
                    onAddToPlaylist={onAddToPlaylist}
                    queueContext={results.songs}
                  />
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'artists') && results.artists.length > 0 && (
            <section className="space-y-4">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-[#2D1B3D]">
                <UserRound className="h-5 w-5 text-[#8B5CF6]" />
                Nghệ sĩ ({results.artists.length})
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {results.artists.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => onSelectArtist(artist.id)}
                    className="flex items-center gap-4 rounded-[28px] p-5 text-left neu-extruded neu-extruded-hover"
                  >
                    <CoverArt
                      src={artist.avatarUrl}
                      alt={artist.name}
                      title={artist.name}
                      size="sm"
                      className="h-16 w-16 shrink-0 rounded-2xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                        {artist.name}
                      </p>
                      <p className="truncate text-xs font-bold text-[#6D28D9]">{artist.roleLabel}</p>
                      <p className="mt-1 truncate text-xs text-[#645378]">{artist.city}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'albums') && results.albums.length > 0 && (
            <section className="space-y-4">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-[#2D1B3D]">
                <Disc className="h-5 w-5 text-[#8B5CF6]" />
                Album ({results.albums.length})
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {results.albums.map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onSelectAlbum(al.id)}
                    className="flex items-center gap-4 rounded-[28px] p-5 text-left neu-extruded neu-extruded-hover"
                  >
                    <CoverArt
                      src={al.coverUrl}
                      alt={al.title}
                      title={al.title}
                      size="sm"
                      className="h-16 w-16 shrink-0 rounded-2xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                        {al.title}
                      </p>
                      <p className="truncate text-xs font-bold text-[#6D28D9]">{al.artistName}</p>
                      <p className="mt-1 text-xs text-[#645378]">
                        {al.releaseYear} · {al.songIds.length} bài hát
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'playlists') && results.playlists.length > 0 && (
            <section className="space-y-4">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-[#2D1B3D]">
                <Disc3 className="h-5 w-5 text-[#8B5CF6]" />
                Playlist ({results.playlists.length})
              </h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {results.playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onSelectPlaylist(pl.id)}
                    className="flex items-center gap-4 rounded-[28px] p-5 text-left neu-extruded neu-extruded-hover"
                  >
                    <CoverArt
                      src={pl.coverUrl}
                      alt={pl.title}
                      title={pl.title}
                      size="sm"
                      className="h-16 w-16 shrink-0 rounded-2xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                        {pl.title}
                      </p>
                      <p className="truncate text-xs font-bold text-[#6D28D9]">{pl.moodOrGenre}</p>
                      <p className="mt-1 text-xs text-[#645378]">{pl.songIds.length} bài hát</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(scope === 'all' || scope === 'podcasts') && results.podcasts.length > 0 && (
            <section className="space-y-4">
              <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-[#2D1B3D]">
                <Mic className="h-5 w-5 text-[#D96AA7]" />
                Podcast & Sách nói ({results.podcasts.length})
              </h2>
              <div className="grid gap-5 sm:grid-cols-2">
                {results.podcasts.map((pod) => {
                  const playable = hasPlayableSource(pod);
                  return (
                    <div
                      key={pod.id}
                      className="flex items-center justify-between gap-4 rounded-[28px] p-5 neu-extruded neu-extruded-hover"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPodcast(pod)}
                        className="flex min-w-0 flex-1 items-center gap-4 text-left"
                      >
                        <CoverArt
                          src={pod.coverUrl}
                          alt={pod.title}
                          title={pod.title}
                          size="sm"
                          className="h-16 w-16 shrink-0 rounded-2xl"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-bold text-[#6D28D9]">
                            {pod.category} · {pod.topic}
                          </p>
                          <p className="truncate font-display text-base font-extrabold text-[#2D1B3D]">
                            {pod.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#645378]">
                            {pod.hostName} · {formatDuration(pod.durationSec)}
                          </p>
                        </div>
                      </button>
                      {playable && (
                        <button
                          type="button"
                          onClick={() => playPodcast(pod, results.podcasts)}
                          className="neu-btn-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                          aria-label={`Phát ${pod.title}`}
                        >
                          <Play className="h-4 w-4 fill-white ml-0.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
