import React, { useMemo, useState } from 'react';
import { ArrowLeft, Disc, Play, Search } from 'lucide-react';
import type { Album, Playlist, Song } from '../types';
import { CoverArt } from './CoverArt';
import { SongCard } from './SongCard';
import { hasPlayableSource } from '../utils/embedParser';
import { matchesSearchQuery } from '../utils/searchUtils';
import { usePlayer } from '../context/PlayerContext';

interface AlbumsPageProps {
  albums: Album[];
  songs: Song[];
  selectedAlbumId: string | null;
  onSelectAlbum: (albumId: string | null) => void;
  favoriteSongIds: string[];
  userPlaylists: Playlist[];
  onToggleFavorite: (songId: string) => void;
  onSelectSong: (song: Song) => void;
  onSelectArtistByName: (artistName: string) => void;
  onAddToPlaylist?: (song: Song, playlistId: string) => void;
  songRatingMap: Map<string, { avg: number; count: number }>;
}

export const AlbumsPage: React.FC<AlbumsPageProps> = ({
  albums,
  songs,
  selectedAlbumId,
  onSelectAlbum,
  favoriteSongIds,
  userPlaylists,
  onToggleFavorite,
  onSelectSong,
  onSelectArtistByName,
  onAddToPlaylist,
  songRatingMap,
}) => {
  const { playSong } = usePlayer();
  const [query, setQuery] = useState('');

  const activeAlbum = useMemo(
    () => (selectedAlbumId ? albums.find((a) => a.id === selectedAlbumId) || null : null),
    [albums, selectedAlbumId]
  );

  const getSongsForAlbum = (album: Album): Song[] => {
    const byId = album.songIds
      .map((id) => songs.find((s) => s.id === id))
      .filter((s): s is Song => Boolean(s));
    const seen = new Set(byId.map((s) => s.id));
    const linked = songs.filter((s) => s.albumId === album.id && !seen.has(s.id));
    return [...byId, ...linked];
  };

  const filteredAlbums = useMemo(
    () =>
      albums.filter((al) =>
        matchesSearchQuery(query, [al.title, al.artistName, al.genre, al.description])
      ),
    [albums, query]
  );

  if (activeAlbum) {
    const albumSongs = getSongsForAlbum(activeAlbum);
    const playableSongs = albumSongs.filter((s) => hasPlayableSource(s));

    return (
      <div className="space-y-8">
        <button
          type="button"
          onClick={() => onSelectAlbum(null)}
          className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách Album
        </button>

        <section className="flex flex-col gap-6 rounded-[32px] p-6 sm:p-8 neu-extruded sm:flex-row sm:items-center">
          <div className="h-44 w-44 shrink-0 overflow-hidden rounded-3xl p-2 neu-inset-deep">
            <CoverArt
              src={activeAlbum.coverUrl}
              alt={`Ảnh bìa album ${activeAlbum.title}`}
              title={activeAlbum.title}
              artist={activeAlbum.artistName}
              className="h-full w-full rounded-2xl"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#6D28D9]">
              Album · {activeAlbum.genre} · {activeAlbum.releaseYear}
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
              {activeAlbum.title}
            </h1>
            <button
              type="button"
              onClick={() => onSelectArtistByName(activeAlbum.artistName)}
              className="mt-1 text-sm font-bold text-[#6D28D9] hover:underline"
            >
              {activeAlbum.artistName}
            </button>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#645378]">
              {activeAlbum.description}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {playableSongs.length > 0 && (
                <button
                  type="button"
                  onClick={() => playSong(playableSongs[0], playableSongs)}
                  className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white"
                >
                  <Play className="h-3.5 w-3.5 fill-white" />
                  Phát toàn bộ Album ({playableSongs.length} bài)
                </button>
              )}
              <span className="font-mono text-xs font-semibold text-[#645378] tabular-nums">
                {albumSongs.length} bài hát trong album
              </span>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
            Danh sách bài hát
          </h2>
          {albumSongs.length === 0 ? (
            <div className="rounded-[32px] p-10 text-center neu-inset-deep">
              <p className="text-sm text-[#645378]">Album này chưa có bài hát nào được gắn vào.</p>
            </div>
          ) : (
            albumSongs.map((song, idx) => (
              <SongCard
                key={song.id}
                song={song}
                index={idx}
                layout="row"
                isFavorite={favoriteSongIds.includes(song.id)}
                onToggleFavorite={onToggleFavorite}
                onSelectSong={onSelectSong}
                onSelectArtist={onSelectArtistByName}
                userPlaylists={userPlaylists}
                onAddToPlaylist={onAddToPlaylist}
                queueContext={albumSongs}
                ratingSummary={songRatingMap.get(song.id)}
              />
            ))
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 pb-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Album & Đĩa nhạc
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            Tổng hợp các album, EP và tuyển tập đặc sắc của nghệ sĩ indie & underground Việt Nam.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#645378]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên album, nghệ sĩ..."
            className="neu-input h-12 w-full rounded-2xl pr-4 pl-11 text-sm text-[#2D1B3D]"
          />
        </div>
      </div>

      <div className="neu-divider" />

      {filteredAlbums.length === 0 ? (
        <div className="rounded-[32px] p-12 text-center neu-inset-deep">
          <Disc className="mx-auto h-10 w-10 text-[#8B5CF6]" />
          <p className="mt-3 font-display text-base font-bold text-[#2D1B3D]">
            Không tìm thấy album phù hợp
          </p>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredAlbums.map((al) => {
            const alSongs = getSongsForAlbum(al);
            const playable = alSongs.filter((s) => hasPlayableSource(s));
            return (
              <article
                key={al.id}
                className="group flex flex-col rounded-[32px] p-5 neu-extruded neu-extruded-hover"
              >
                <button
                  type="button"
                  onClick={() => onSelectAlbum(al.id)}
                  className="relative aspect-square w-full overflow-hidden rounded-2xl p-1.5 text-left neu-inset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                >
                  <div className="relative h-full w-full overflow-hidden rounded-xl">
                    <CoverArt
                      src={al.coverUrl}
                      alt={al.title}
                      title={al.title}
                      artist={al.artistName}
                      className="h-full w-full"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2D1B3D]/80 via-transparent to-transparent" />
                    <div className="absolute right-3 bottom-3 left-3">
                      <p className="text-[11px] font-bold text-[#F8C8DC]">
                        {al.releaseYear} · {al.genre}
                      </p>
                      <h2 className="line-clamp-2 font-display text-lg font-extrabold text-white">
                        {al.title}
                      </h2>
                    </div>
                  </div>
                </button>

                <div className="flex flex-1 flex-col justify-between pt-4 px-1">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectArtistByName(al.artistName)}
                      className="text-xs font-bold text-[#6D28D9] hover:underline"
                    >
                      {al.artistName}
                    </button>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#645378]">
                      {al.description}
                    </p>
                  </div>

                  <div className="mt-4">
                    <div className="neu-divider mb-3" />
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-[#645378] tabular-nums">
                        {alSongs.length} bài hát
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectAlbum(al.id)}
                          className="neu-btn h-9 rounded-2xl px-3.5 text-xs font-bold text-[#2D1B3D]"
                        >
                          Xem album
                        </button>
                        {playable.length > 0 && (
                          <button
                            type="button"
                            onClick={() => playSong(playable[0], playable)}
                            className="neu-btn-primary flex h-9 w-9 items-center justify-center rounded-full text-white"
                            aria-label={`Phát album ${al.title}`}
                          >
                            <Play className="h-3.5 w-3.5 fill-white ml-0.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
