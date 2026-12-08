import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  Album,
  Artist,
  Favorite,
  ListenHistoryEntry,
  Playlist,
  PlaylistSong,
  Podcast,
  ReviewItem,
  Song,
  User,
} from '../src/types';
import {
  INITIAL_ALBUMS,
  INITIAL_ARTISTS,
  INITIAL_PLAYLISTS,
  INITIAL_PODCASTS,
  INITIAL_SONGS,
} from './seedData';

export interface StoredUser extends User {
  passwordHash: string;
  passwordSalt: string;
}

export interface PlatformAnalytics {
  totalVisits: number;
  dailyVisits: Record<string, number>;
  dailyPlays: Record<string, number>;
}

export interface MuseDatabase {
  songs: Song[];
  albums: Album[];
  playlists: Playlist[];
  playlistSongs: PlaylistSong[];
  favorites: Favorite[];
  podcasts: Podcast[];
  listenHistory: ListenHistoryEntry[];
  artists: Artist[];
  users: StoredUser[];
  reviews: ReviewItem[];
  adminPasscodeHash: string | null;
  adminPasscodeSalt: string | null;
  adminEmail: string | null;
  analytics: PlatformAnalytics;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'muse-db.json');

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function buildPlaylistSongsIndex(playlists: Playlist[]): PlaylistSong[] {
  const entries: PlaylistSong[] = [];
  for (const pl of playlists) {
    const ownerUserId = pl.curatorUserId || 'seed';
    const visibility = pl.visibility || 'public';
    const songIds = Array.isArray(pl.songIds) ? pl.songIds : [];
    songIds.forEach((songId, position) => {
      entries.push({
        id: `${pl.id}__${songId}__${position}`,
        playlistId: pl.id,
        songId,
        position,
        ownerUserId,
        visibility,
        addedAt: pl.createdAt || new Date().toISOString(),
      });
    });
  }
  return entries;
}

function createInitialDb(): MuseDatabase {
  return {
    songs: INITIAL_SONGS.map((s) => ({ ...s, musePlays: s.musePlays ?? 0 })),
    albums: INITIAL_ALBUMS,
    playlists: INITIAL_PLAYLISTS,
    playlistSongs: buildPlaylistSongsIndex(INITIAL_PLAYLISTS),
    favorites: [],
    podcasts: INITIAL_PODCASTS.map((p) => ({ ...p, musePlays: p.musePlays ?? 0 })),
    listenHistory: [],
    artists: INITIAL_ARTISTS,
    users: [],
    reviews: [],
    adminPasscodeHash: null,
    adminPasscodeSalt: null,
    adminEmail: null,
    analytics: {
      totalVisits: 0,
      dailyVisits: {},
      dailyPlays: {},
    },
  };
}

let cachedDb: MuseDatabase | null = null;

export function loadDb(): MuseDatabase {
  if (cachedDb) return cachedDb;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_PATH)) {
    const initial = createInitialDb();
    saveDb(initial);
    cachedDb = initial;
    return cachedDb;
  }

  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<MuseDatabase>;

    const seedAlbumMap = new Map<string, { id: string; title: string }>();
    for (const al of INITIAL_ALBUMS) {
      for (const sid of al.songIds) {
        seedAlbumMap.set(sid, { id: al.id, title: al.title });
      }
    }

    const cleanSongs: Song[] = Array.isArray(parsed.songs)
      ? parsed.songs
          .filter((s) => s.sourceType !== 'studio' && !s.sourceUrl?.startsWith('/api/audio/'))
          .map((s) => {
            const album = seedAlbumMap.get(s.id);
            return {
              ...s,
              ...(s.albumId ? {} : album ? { albumId: album.id, albumName: album.title } : {}),
              musePlays:
                typeof s.musePlays === 'number' && Number.isFinite(s.musePlays) && s.musePlays >= 0
                  ? Math.round(s.musePlays)
                  : 0,
              visibility: s.visibility || 'public',
              approvalStatus: s.approvalStatus || 'approved',
            };
          })
      : [];

    const cleanPlaylists: Playlist[] = Array.isArray(parsed.playlists)
      ? parsed.playlists.map((pl) => ({
          ...pl,
          curatorUserId: pl.curatorUserId || 'seed',
          visibility: pl.visibility || 'public',
          isPersonal: typeof pl.isPersonal === 'boolean' ? pl.isPersonal : pl.curatorUserId !== undefined && pl.curatorUserId !== 'seed',
          songIds: Array.isArray(pl.songIds)
            ? pl.songIds.filter((id) => id !== 'muse-orig-1' && id !== 'muse-orig-2')
            : [],
        }))
      : INITIAL_PLAYLISTS;

    const users = Array.isArray(parsed.users) ? parsed.users : [];
    const playlistsFinal = cleanPlaylists.length > 0 ? cleanPlaylists : INITIAL_PLAYLISTS;
    const albumsFinal =
      Array.isArray(parsed.albums) && parsed.albums.length > 0 ? parsed.albums : INITIAL_ALBUMS;
    const podcastsFinal =
      Array.isArray(parsed.podcasts) && parsed.podcasts.length > 0
        ? parsed.podcasts.map((p) => ({
            ...p,
            musePlays:
              typeof p.musePlays === 'number' && Number.isFinite(p.musePlays) && p.musePlays >= 0
                ? Math.round(p.musePlays)
                : 0,
          }))
        : INITIAL_PODCASTS.map((p) => ({ ...p, musePlays: p.musePlays ?? 0 }));

    const favoritesFinal: Favorite[] = Array.isArray(parsed.favorites)
      ? parsed.favorites
      : users.flatMap((u) =>
          (Array.isArray(u.favoriteSongIds) ? u.favoriteSongIds : []).map((songId) => ({
            id: `${u.id}__${songId}`,
            userId: u.id,
            songId,
            createdAt: u.createdAt || new Date().toISOString(),
          }))
        );

    const playlistSongsFinal =
      Array.isArray(parsed.playlistSongs) && parsed.playlistSongs.length > 0
        ? parsed.playlistSongs
        : buildPlaylistSongsIndex(playlistsFinal);

    const rawAnalytics = parsed.analytics;
    cachedDb = {
      songs: cleanSongs.length > 0 ? cleanSongs : INITIAL_SONGS,
      albums: albumsFinal,
      playlists: playlistsFinal,
      playlistSongs: playlistSongsFinal,
      favorites: favoritesFinal,
      podcasts: podcastsFinal,
      listenHistory: Array.isArray(parsed.listenHistory) ? parsed.listenHistory : [],
      artists:
        Array.isArray(parsed.artists) && parsed.artists.length > 0
          ? parsed.artists
          : INITIAL_ARTISTS,
      users,
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      adminPasscodeHash: parsed.adminPasscodeHash ?? null,
      adminPasscodeSalt: parsed.adminPasscodeSalt ?? null,
      adminEmail: parsed.adminEmail ?? null,
      analytics: {
        totalVisits:
          typeof rawAnalytics?.totalVisits === 'number' && Number.isFinite(rawAnalytics.totalVisits)
            ? rawAnalytics.totalVisits
            : 0,
        dailyVisits:
          rawAnalytics?.dailyVisits && typeof rawAnalytics.dailyVisits === 'object'
            ? rawAnalytics.dailyVisits
            : {},
        dailyPlays:
          rawAnalytics?.dailyPlays && typeof rawAnalytics.dailyPlays === 'object'
            ? rawAnalytics.dailyPlays
            : {},
      },
    };
    return cachedDb;
  } catch {
    const fallback = createInitialDb();
    saveDb(fallback);
    cachedDb = fallback;
    return cachedDb;
  }
}

export function saveDb(db: MuseDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
  cachedDb = db;
}

export function sanitizeUser(user: StoredUser): User {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    artistBio: user.artistBio,
    favoriteSongIds: Array.isArray(user.favoriteSongIds) ? user.favoriteSongIds : [],
    createdAt: user.createdAt,
  };
}

export function isSafeMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.includes('..')) return false;
  if (
    url.startsWith('/api/uploads/covers/') ||
    url.startsWith('/api/uploads/audio/') ||
    url.startsWith('/src/assets/')
  ) {
    return true;
  }
  if (url.startsWith('svg-preset:') || url.startsWith('muse-media://')) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
