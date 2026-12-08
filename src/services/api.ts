import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  INITIAL_ALBUMS,
  INITIAL_ARTISTS,
  INITIAL_PLAYLISTS,
  INITIAL_PODCASTS,
  INITIAL_SONGS,
} from '../data/seedCatalog';
import { hasPlayableSource, parseMusicSourceUrl } from '../utils/embedParser';
import { setResolvedMediaCache } from './mediaCache';
import type {
  AdminStats,
  AiRecommendationResult,
  Album,
  ApprovalStatus,
  Artist,
  CommunityMember,
  ContentVisibility,
  Favorite,
  Genre,
  ListenHistoryEntry,
  Mood,
  Playlist,
  PlaylistSong,
  Podcast,
  PodcastCategory,
  ReviewItem,
  Song,
  User,
} from '../types';

const BOOTSTRAPPED_ADMIN_EMAIL = 'huathivien2005@gmail.com';

const ALLOWED_GENRES: Genre[] = [
  'Indie Pop',
  'Lo-fi / Acoustic',
  'Underground / Rap',
  'Rock / Alternative',
  'Nhạc Sinh Viên',
  'Sáng tác gốc',
];

const ALLOWED_MOODS: Mood[] = [
  'Chill đêm khuya',
  'Thanh xuân rực rỡ',
  'Sâu lắng suy tư',
  'Năng lượng đường phố',
  'Mộc mạc sinh viên',
];

// In-memory session state for username/displayName/password accounts (never localStorage)
let serverAuthToken: string | null = null;
let activeServerUser: User | null = null;

// Concurrency deduplication for Firestore bootstrap/sync operations
const inFlightProfileSyncs = new Map<string, Promise<User>>();
let inFlightSeedPromise: Promise<boolean> | null = null;

function isFirebaseVerifiedUser(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (serverAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${serverAuthToken}`);
  }
  if (!headers.has('X-Firebase-Id-Token') && auth.currentUser?.emailVerified) {
    const token = await auth.currentUser.getIdToken().catch(() => '');
    if (token) headers.set('X-Firebase-Id-Token', token);
  }
  return fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });
}

function slugifyId(prefix: string, name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${clean || 'item'}-${rand}`.slice(0, 120);
}

function toIsoString(val: unknown, fallback = new Date().toISOString()): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function isValidMediaUrlString(url: string): boolean {
  if (!url || url.length > 700) return false;
  return (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('/src/assets/') ||
    url.startsWith('/api/uploads/') ||
    /^svg-preset:[a-z]+$/.test(url) ||
    /^muse-media:\/\/[a-zA-Z0-9_-]+$/.test(url)
  );
}

function cleanSongDoc(id: string, raw: Record<string, unknown>): Song {
  const bpmNum = typeof raw.bpm === 'number' && raw.bpm > 0 ? Math.round(raw.bpm) : undefined;
  return {
    id,
    title: String(raw.title || ''),
    artistId: String(raw.artistId || ''),
    artistName: String(raw.artistName || ''),
    albumId: typeof raw.albumId === 'string' && raw.albumId ? raw.albumId : undefined,
    albumName: typeof raw.albumName === 'string' && raw.albumName ? raw.albumName : undefined,
    sourceUrl: String(raw.sourceUrl || ''),
    embedUrl: String(raw.embedUrl || ''),
    sourceType: (raw.sourceType as Song['sourceType']) || 'youtube',
    coverUrl: String(raw.coverUrl || 'svg-preset:rose'),
    genre: (raw.genre as Genre) || 'Indie Pop',
    mood: (raw.mood as Mood) || 'Chill đêm khuya',
    ...(bpmNum ? { bpm: bpmNum } : {}),
    durationSec: Number(raw.durationSec) || 215,
    description: String(raw.description || ''),
    lyrics: typeof raw.lyrics === 'string' && raw.lyrics ? raw.lyrics : undefined,
    isOriginalGroupWork: Boolean(raw.isOriginalGroupWork),
    plays: Number(raw.plays) || 0,
    musePlays: typeof raw.musePlays === 'number' && raw.musePlays >= 0 ? Math.round(raw.musePlays) : 0,
    likes: Number(raw.likes) || 0,
    releaseDate: String(raw.releaseDate || new Date().toISOString().slice(0, 10)),
    isNewRelease: Boolean(raw.isNewRelease),
    isTrending: Boolean(raw.isTrending),
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    approvalStatus:
      raw.approvalStatus === 'pending' || raw.approvalStatus === 'rejected'
        ? raw.approvalStatus
        : 'approved',
    uploadedByUserId: typeof raw.uploadedByUserId === 'string' ? raw.uploadedByUserId : undefined,
    uploadedByRole: (raw.uploadedByRole as Song['uploadedByRole']) || 'seed',
    createdAt: toIsoString(raw.createdAt),
  };
}

function cleanAlbumDoc(id: string, raw: Record<string, unknown>): Album {
  return {
    id,
    title: String(raw.title || ''),
    artistId: String(raw.artistId || ''),
    artistName: String(raw.artistName || ''),
    coverUrl: String(raw.coverUrl || '/src/assets/images/album_vinyl_cover_1796738649168.jpg'),
    releaseYear: Number(raw.releaseYear) || 2024,
    genre: String(raw.genre || 'Indie Pop'),
    description: String(raw.description || ''),
    songIds: Array.isArray(raw.songIds) ? raw.songIds.map(String) : [],
    ownerUserId: typeof raw.ownerUserId === 'string' ? raw.ownerUserId : undefined,
    createdAt: toIsoString(raw.createdAt),
  };
}

function cleanPlaylistDoc(id: string, raw: Record<string, unknown>): Playlist {
  const curatorUserId = typeof raw.curatorUserId === 'string' ? raw.curatorUserId : 'seed';
  return {
    id,
    title: String(raw.title || ''),
    moodOrGenre: String(raw.moodOrGenre || ''),
    description: String(raw.description || ''),
    coverUrl: String(raw.coverUrl || 'svg-preset:rose'),
    songIds: Array.isArray(raw.songIds) ? raw.songIds.map(String) : [],
    curatorName: String(raw.curatorName || 'Ban biên tập MUSE'),
    curatorUserId,
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    isPersonal:
      typeof raw.isPersonal === 'boolean' ? raw.isPersonal : curatorUserId !== 'seed',
    createdAt: toIsoString(raw.createdAt),
  };
}

function cleanPlaylistSongDoc(id: string, raw: Record<string, unknown>): PlaylistSong {
  return {
    id,
    playlistId: String(raw.playlistId || ''),
    songId: String(raw.songId || ''),
    position: Number(raw.position) || 0,
    ownerUserId: String(raw.ownerUserId || 'seed'),
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    addedAt: toIsoString(raw.addedAt),
  };
}

function cleanFavoriteDoc(id: string, raw: Record<string, unknown>): Favorite {
  return {
    id,
    userId: String(raw.userId || ''),
    songId: String(raw.songId || ''),
    createdAt: toIsoString(raw.createdAt),
  };
}

function cleanPodcastDoc(id: string, raw: Record<string, unknown>): Podcast {
  const st = raw.sourceType;
  const sourceType: Podcast['sourceType'] =
    st === 'mp3' || st === 'youtube' || st === 'soundcloud' ? st : 'none';
  return {
    id,
    title: String(raw.title || ''),
    hostName: String(raw.hostName || 'Ban biên tập MUSE'),
    category: raw.category === 'Sách nói' ? 'Sách nói' : 'Podcast',
    topic: String(raw.topic || 'Âm nhạc độc lập'),
    description: String(raw.description || ''),
    coverUrl: String(raw.coverUrl || '/src/assets/images/podcast_studio_mic_1796738628202.jpg'),
    sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : '',
    embedUrl: typeof raw.embedUrl === 'string' ? raw.embedUrl : '',
    sourceType,
    durationSec: Number(raw.durationSec) || 1200,
    plays: Number(raw.plays) || 0,
    musePlays: typeof raw.musePlays === 'number' && raw.musePlays >= 0 ? Math.round(raw.musePlays) : 0,
    visibility: raw.visibility === 'private' ? 'private' : 'public',
    approvalStatus:
      raw.approvalStatus === 'pending' || raw.approvalStatus === 'rejected'
        ? raw.approvalStatus
        : 'approved',
    uploadedByUserId: typeof raw.uploadedByUserId === 'string' ? raw.uploadedByUserId : undefined,
    createdAt: toIsoString(raw.createdAt),
  };
}

function cleanListenHistoryDoc(id: string, raw: Record<string, unknown>): ListenHistoryEntry {
  return {
    id,
    userId: String(raw.userId || ''),
    itemId: String(raw.itemId || ''),
    itemType: raw.itemType === 'podcast' ? 'podcast' : 'song',
    title: String(raw.title || ''),
    artistName: String(raw.artistName || ''),
    coverUrl: String(raw.coverUrl || 'svg-preset:rose'),
    playedAt: toIsoString(raw.playedAt),
  };
}

function cleanArtistDoc(id: string, raw: Record<string, unknown>): Artist {
  return {
    id,
    name: String(raw.name || ''),
    roleLabel: String(raw.roleLabel || ''),
    city: String(raw.city || 'Việt Nam'),
    bio: String(raw.bio || ''),
    avatarUrl: String(raw.avatarUrl || 'svg-preset:rose'),
    followers: Number(raw.followers) || 0,
    verifiedIndie: Boolean(raw.verifiedIndie),
  };
}

function cleanReviewDoc(id: string, raw: Record<string, unknown>): ReviewItem {
  return {
    id,
    targetType: raw.targetType === 'song' ? 'song' : 'platform',
    targetId: String(raw.targetId || 'muse-platform'),
    userId: String(raw.userId || ''),
    authorName: String(raw.authorName || 'Thành viên MUSE'),
    authorRole: (raw.authorRole as ReviewItem['authorRole']) || 'listener',
    rating: Number(raw.rating) || 5,
    comment: String(raw.comment || ''),
    createdAt: toIsoString(raw.createdAt),
  };
}

function sortSongsNewestFirst(list: Song[]): Song[] {
  return [...list].sort((a, b) => {
    const aCommunity = a.uploadedByRole && a.uploadedByRole !== 'seed' ? 1 : 0;
    const bCommunity = b.uploadedByRole && b.uploadedByRole !== 'seed' ? 1 : 0;
    if (aCommunity !== bCommunity) return bCommunity - aCommunity;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function mergeSeedCatalogIfNotSeeded(
  songs: Song[],
  albums: Album[],
  playlists: Playlist[],
  podcasts: Podcast[],
  artists: Artist[],
  isSeededV41: boolean
): {
  songs: Song[];
  albums: Album[];
  playlists: Playlist[];
  podcasts: Podcast[];
  artists: Artist[];
} {
  const songMap = new Map<string, Song>();
  if (!isSeededV41 || songs.length === 0) {
    for (const s of INITIAL_SONGS) songMap.set(s.id, s);
  }
  for (const s of songs) songMap.set(s.id, s);

  const albumMap = new Map<string, Album>();
  if (!isSeededV41 || albums.length === 0) {
    for (const al of INITIAL_ALBUMS) albumMap.set(al.id, al);
  }
  for (const al of albums) albumMap.set(al.id, al);

  const plMap = new Map<string, Playlist>();
  if (!isSeededV41 || playlists.length === 0) {
    for (const p of INITIAL_PLAYLISTS) plMap.set(p.id, p);
  }
  for (const p of playlists) plMap.set(p.id, p);

  const podMap = new Map<string, Podcast>();
  if (!isSeededV41 || podcasts.length === 0) {
    for (const pod of INITIAL_PODCASTS) podMap.set(pod.id, pod);
  }
  for (const pod of podcasts) podMap.set(pod.id, pod);

  const artistMap = new Map<string, Artist>();
  if (!isSeededV41 || artists.length === 0) {
    for (const a of INITIAL_ARTISTS) artistMap.set(a.id, a);
  }
  for (const a of artists) artistMap.set(a.id, a);

  return {
    songs: sortSongsNewestFirst(Array.from(songMap.values())),
    albums: Array.from(albumMap.values()).sort((a, b) => b.releaseYear - a.releaseYear),
    playlists: Array.from(plMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    podcasts: Array.from(podMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    artists: Array.from(artistMap.values()),
  };
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values());
}

function buildSeedSongPayload(s: Song): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: s.id,
    title: s.title.slice(0, 140),
    artistId: s.artistId,
    artistName: s.artistName.slice(0, 100),
    sourceUrl: s.sourceUrl.slice(0, 600),
    embedUrl: s.embedUrl.slice(0, 700),
    sourceType: s.sourceType,
    coverUrl: s.coverUrl.slice(0, 600),
    genre: s.genre,
    mood: s.mood,
    durationSec: s.durationSec,
    description: s.description.slice(0, 1000),
    plays: s.plays,
    musePlays: 0,
    likes: s.likes,
    releaseDate: s.releaseDate.slice(0, 32),
    visibility: 'public',
    approvalStatus: 'approved',
    uploadedByUserId: 'seed',
    uploadedByRole: 'seed',
    createdAt: serverTimestamp(),
  };
  if (s.albumId) payload.albumId = s.albumId;
  if (s.albumName) payload.albumName = s.albumName.slice(0, 140);
  if (s.bpm) payload.bpm = s.bpm;
  if (s.lyrics) payload.lyrics = s.lyrics.slice(0, 6000);
  if (typeof s.isOriginalGroupWork === 'boolean') payload.isOriginalGroupWork = s.isOriginalGroupWork;
  if (typeof s.isNewRelease === 'boolean') payload.isNewRelease = s.isNewRelease;
  if (typeof s.isTrending === 'boolean') payload.isTrending = s.isTrending;
  return payload;
}

export async function seedInitialCatalogIfAdmin(user: User | null): Promise<boolean> {
  if (!user || user.role !== 'admin' || !isFirebaseVerifiedUser() || !auth.currentUser) {
    return false;
  }
  if (inFlightSeedPromise) {
    return inFlightSeedPromise;
  }

  const fbUid = auth.currentUser.uid;
  inFlightSeedPromise = (async () => {
    try {
      const seedRef = doc(db, 'meta', 'seedState');
      const seedSnap = await getDoc(seedRef);
      const currentVersion = seedSnap.exists() ? Number(seedSnap.data()?.version || 40) : 0;
      if (currentVersion >= 41) return false;

      const batch = writeBatch(db);
      if (!seedSnap.exists()) {
        for (const s of INITIAL_SONGS) {
          batch.set(doc(db, 'songs', s.id), buildSeedSongPayload(s));
        }
        for (const pl of INITIAL_PLAYLISTS) {
          batch.set(doc(db, 'playlists', pl.id), {
            id: pl.id,
            title: pl.title.slice(0, 120),
            moodOrGenre: pl.moodOrGenre.slice(0, 100),
            description: pl.description.slice(0, 600),
            coverUrl: pl.coverUrl.slice(0, 600),
            songIds: pl.songIds.slice(0, 100),
            curatorName: pl.curatorName.slice(0, 80),
            curatorUserId: 'seed',
            visibility: 'public',
            isPersonal: false,
            createdAt: serverTimestamp(),
          });
        }
        for (const a of INITIAL_ARTISTS) {
          batch.set(doc(db, 'artists', a.id), {
            id: a.id,
            name: a.name.slice(0, 100),
            roleLabel: a.roleLabel.slice(0, 120),
            city: a.city.slice(0, 80),
            bio: a.bio.slice(0, 600),
            avatarUrl: a.avatarUrl.slice(0, 600),
            followers: a.followers,
            verifiedIndie: a.verifiedIndie,
            ownerUserId: 'seed',
            createdAt: serverTimestamp(),
          });
        }
      } else {
        // Migrate existing v40 songs & playlists without resetting plays/likes
        const existingSongsSnap = await getDocs(collection(db, 'songs'));
        const existingSongMap = new Map(existingSongsSnap.docs.map((d) => [d.id, d.data()]));
        for (const s of INITIAL_SONGS) {
          const existing = existingSongMap.get(s.id);
          if (existing) {
            batch.update(doc(db, 'songs', s.id), {
              visibility: existing.visibility || 'public',
              approvalStatus: existing.approvalStatus || 'approved',
              ...(s.albumId ? { albumId: s.albumId, albumName: s.albumName } : {}),
            });
          } else {
            batch.set(doc(db, 'songs', s.id), buildSeedSongPayload(s));
          }
        }
        const existingPlSnap = await getDocs(collection(db, 'playlists'));
        const existingPlSet = new Set(existingPlSnap.docs.map((d) => d.id));
        for (const pl of INITIAL_PLAYLISTS) {
          if (existingPlSet.has(pl.id)) {
            batch.update(doc(db, 'playlists', pl.id), {
              visibility: 'public',
              isPersonal: false,
            });
          } else {
            batch.set(doc(db, 'playlists', pl.id), {
              id: pl.id,
              title: pl.title.slice(0, 120),
              moodOrGenre: pl.moodOrGenre.slice(0, 100),
              description: pl.description.slice(0, 600),
              coverUrl: pl.coverUrl.slice(0, 600),
              songIds: pl.songIds.slice(0, 100),
              curatorName: pl.curatorName.slice(0, 80),
              curatorUserId: 'seed',
              visibility: 'public',
              isPersonal: false,
              createdAt: serverTimestamp(),
            });
          }
        }
      }

      // Seed Albums & Podcasts & PlaylistSongs join entries
      const existingAlbumsSnap = await getDocs(collection(db, 'albums'));
      const existingAlbumIds = new Set(existingAlbumsSnap.docs.map((d) => d.id));
      for (const al of INITIAL_ALBUMS) {
        if (!existingAlbumIds.has(al.id)) {
          batch.set(doc(db, 'albums', al.id), {
            id: al.id,
            title: al.title.slice(0, 140),
            artistId: al.artistId,
            artistName: al.artistName.slice(0, 100),
            coverUrl: al.coverUrl.slice(0, 600),
            releaseYear: al.releaseYear,
            genre: al.genre.slice(0, 80),
            description: al.description.slice(0, 800),
            songIds: al.songIds.slice(0, 60),
            ownerUserId: 'seed',
            createdAt: serverTimestamp(),
          });
        }
      }

      const existingPodsSnap = await getDocs(collection(db, 'podcasts'));
      const existingPodIds = new Set(existingPodsSnap.docs.map((d) => d.id));
      for (const pod of INITIAL_PODCASTS) {
        if (!existingPodIds.has(pod.id)) {
          batch.set(doc(db, 'podcasts', pod.id), {
            id: pod.id,
            title: pod.title.slice(0, 160),
            hostName: pod.hostName.slice(0, 100),
            category: pod.category,
            topic: pod.topic.slice(0, 100),
            description: pod.description.slice(0, 1000),
            coverUrl: pod.coverUrl.slice(0, 600),
            sourceType: pod.sourceType,
            durationSec: pod.durationSec,
            plays: pod.plays,
            musePlays: 0,
            visibility: 'public',
            approvalStatus: 'approved',
            uploadedByUserId: 'seed',
            createdAt: serverTimestamp(),
          });
        }
      }

      for (const pl of INITIAL_PLAYLISTS) {
        pl.songIds.forEach((songId, position) => {
          const entryId = `${pl.id}__${songId}__${position}`;
          batch.set(doc(db, 'playlistSongs', entryId), {
            id: entryId,
            playlistId: pl.id,
            songId,
            position,
            ownerUserId: 'seed',
            visibility: 'public',
            addedAt: serverTimestamp(),
          });
        });
      }

      batch.set(seedRef, {
        seeded: true,
        version: 41,
        seededBy: fbUid,
        seededAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'meta/seedState');
    } finally {
      inFlightSeedPromise = null;
    }
  })();

  return inFlightSeedPromise;
}

async function runSyncFirebaseUserProfile(
  fbUser: FirebaseUser,
  preferredRole?: 'listener' | 'artist',
  artistBio?: string,
  customDisplayName?: string
): Promise<User> {
  const uid = fbUser.uid;
  const email = (fbUser.email || '').trim().toLowerCase();
  const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified;

  const adminRef = doc(db, 'admins', uid);
  let isDelegatedAdmin = false;
  if (isBootAdmin) {
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          userId: uid,
          email,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  } else {
    const adminSnap = await getDoc(adminRef).catch(() => null);
    isDelegatedAdmin = Boolean(adminSnap && adminSnap.exists());
  }

  const userRef = doc(db, 'users', uid);
  const pubRef = doc(db, 'publicUsers', uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  if (snap.exists()) {
    const data = snap.data() as Record<string, unknown>;
    const currentRole = (data.role as User['role']) || 'listener';
    const resolvedRole: User['role'] =
      isBootAdmin || isDelegatedAdmin
        ? 'admin'
        : currentRole === 'admin'
          ? 'listener'
          : currentRole;
    const storedUsername = String(
      data.username || (email.split('@')[0] || uid).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 60)
    );
    const storedDisplay = String(data.displayName || fbUser.displayName || 'Thành viên MUSE').slice(0, 80);

    try {
      if (resolvedRole !== currentRole) {
        await updateDoc(userRef, { role: resolvedRole });
      }
      const pubSnap = await getDoc(pubRef);
      if (!pubSnap.exists()) {
        await setDoc(pubRef, {
          id: uid,
          username: storedUsername,
          displayName: storedDisplay,
          role: resolvedRole,
          createdAt: serverTimestamp(),
        });
      } else {
        const pubData = pubSnap.data() as Record<string, unknown>;
        if (
          pubData.role !== resolvedRole ||
          pubData.displayName !== storedDisplay ||
          pubData.username !== storedUsername
        ) {
          await updateDoc(pubRef, {
            username: storedUsername,
            displayName: storedDisplay,
            role: resolvedRole,
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    return {
      id: uid,
      username: storedUsername,
      email: String(data.email || email),
      displayName: storedDisplay,
      role: resolvedRole,
      artistBio: typeof data.artistBio === 'string' ? data.artistBio : undefined,
      favoriteSongIds: Array.isArray(data.favoriteSongIds) ? data.favoriteSongIds.map(String) : [],
      createdAt: toIsoString(data.createdAt),
    };
  }

  const rawDisplay = (customDisplayName || fbUser.displayName || email.split('@')[0] || 'Thành viên MUSE')
    .normalize('NFC')
    .trim()
    .slice(0, 80);
  const username = (email.split('@')[0] || uid).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 60) || uid;
  const assignedRole: User['role'] =
    isBootAdmin || isDelegatedAdmin
      ? 'admin'
      : preferredRole === 'artist'
        ? 'artist'
        : 'listener';

  const profilePayload: Record<string, unknown> = {
    id: uid,
    username,
    email,
    displayName: rawDisplay,
    role: assignedRole,
    favoriteSongIds: [],
    createdAt: serverTimestamp(),
  };
  if (typeof artistBio === 'string' && artistBio.trim()) {
    profilePayload.artistBio = artistBio.normalize('NFC').trim().slice(0, 400);
  }

  try {
    await setDoc(userRef, profilePayload);
    await setDoc(pubRef, {
      id: uid,
      username,
      displayName: rawDisplay,
      role: assignedRole,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }

  return {
    id: uid,
    username,
    email,
    displayName: rawDisplay,
    role: assignedRole,
    artistBio: typeof profilePayload.artistBio === 'string' ? profilePayload.artistBio : undefined,
    favoriteSongIds: [],
    createdAt: new Date().toISOString(),
  };
}

export async function syncFirebaseUserProfile(
  fbUser: FirebaseUser,
  preferredRole?: 'listener' | 'artist',
  artistBio?: string,
  customDisplayName?: string
): Promise<User> {
  const hasOverrides = Boolean(preferredRole || artistBio || customDisplayName);
  if (!hasOverrides) {
    const existingPromise = inFlightProfileSyncs.get(fbUser.uid);
    if (existingPromise) return existingPromise;
  }

  const promise = runSyncFirebaseUserProfile(
    fbUser,
    preferredRole,
    artistBio,
    customDisplayName
  ).finally(() => {
    inFlightProfileSyncs.delete(fbUser.uid);
  });

  if (!hasOverrides) {
    inFlightProfileSyncs.set(fbUser.uid, promise);
  }
  return promise;
}

export interface CatalogResponse {
  songs: Song[];
  albums: Album[];
  playlists: Playlist[];
  playlistSongs: PlaylistSong[];
  favorites: Favorite[];
  podcasts: Podcast[];
  listenHistory: ListenHistoryEntry[];
  artists: Artist[];
  reviews: ReviewItem[];
  communityMembers: CommunityMember[];
  adminClaimed: boolean;
  hasEnvAdminPasscode: boolean;
  user: User | null;
}

export async function fetchCatalog(): Promise<CatalogResponse> {
  try {
    let currentUser: User | null = null;
    if (isFirebaseVerifiedUser() && auth.currentUser) {
      currentUser = await syncFirebaseUserProfile(auth.currentUser);
      activeServerUser = null;
    }

    const isAdmin = currentUser?.role === 'admin';
    const fbUid = currentUser && isFirebaseVerifiedUser() ? currentUser.id : null;

    const songsPromise = isAdmin
      ? getDocs(collection(db, 'songs'))
      : Promise.all([
          getDocs(
            query(
              collection(db, 'songs'),
              where('visibility', '==', 'public'),
              where('approvalStatus', '==', 'approved')
            )
          ).catch(() => null),
          fbUid
            ? getDocs(query(collection(db, 'songs'), where('uploadedByUserId', '==', fbUid))).catch(
                () => null
              )
            : Promise.resolve(null),
        ]);

    const playlistsPromise = isAdmin
      ? getDocs(collection(db, 'playlists'))
      : Promise.all([
          getDocs(query(collection(db, 'playlists'), where('visibility', '==', 'public'))).catch(
            () => null
          ),
          fbUid
            ? getDocs(
                query(collection(db, 'playlists'), where('curatorUserId', '==', fbUid))
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

    const podcastsPromise = isAdmin
      ? getDocs(collection(db, 'podcasts'))
      : Promise.all([
          getDocs(
            query(
              collection(db, 'podcasts'),
              where('visibility', '==', 'public'),
              where('approvalStatus', '==', 'approved')
            )
          ).catch(() => null),
          fbUid
            ? getDocs(
                query(collection(db, 'podcasts'), where('uploadedByUserId', '==', fbUid))
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

    const [
      songsRes,
      albumsSnap,
      playlistsRes,
      podcastsRes,
      artistsSnap,
      reviewsSnap,
      favSnap,
      histSnap,
      seedSnap,
      serverRes,
    ] = await Promise.all([
      songsPromise,
      getDocs(collection(db, 'albums')).catch(() => null),
      playlistsPromise,
      podcastsPromise,
      getDocs(collection(db, 'artists')),
      getDocs(query(collection(db, 'reviews'), orderBy('createdAt', 'desc'))),
      fbUid
        ? getDocs(query(collection(db, 'favorites'), where('userId', '==', fbUid))).catch(() => null)
        : Promise.resolve(null),
      fbUid
        ? getDocs(query(collection(db, 'listenHistory'), where('userId', '==', fbUid))).catch(
            () => null
          )
        : Promise.resolve(null),
      getDoc(doc(db, 'meta', 'seedState')),
      serverFetch('/api/catalog').catch(() => null),
    ]);

    let fsSongs: Song[] = [];
    if (Array.isArray(songsRes)) {
      const pubDocs = songsRes[0]?.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>)) || [];
      const myDocs = songsRes[1]?.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>)) || [];
      fsSongs = mergeById(myDocs, pubDocs);
    } else if (songsRes) {
      fsSongs = songsRes.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>));
    }

    let fsPlaylists: Playlist[] = [];
    if (Array.isArray(playlistsRes)) {
      const pubDocs =
        playlistsRes[0]?.docs.map((d) => cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)) || [];
      const myDocs =
        playlistsRes[1]?.docs.map((d) => cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)) || [];
      fsPlaylists = mergeById(myDocs, pubDocs);
    } else if (playlistsRes) {
      fsPlaylists = playlistsRes.docs.map((d) =>
        cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)
      );
    }

    let fsPodcasts: Podcast[] = [];
    if (Array.isArray(podcastsRes)) {
      const pubDocs =
        podcastsRes[0]?.docs.map((d) => cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)) || [];
      const myDocs =
        podcastsRes[1]?.docs.map((d) => cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)) || [];
      fsPodcasts = mergeById(myDocs, pubDocs);
    } else if (podcastsRes) {
      fsPodcasts = podcastsRes.docs.map((d) =>
        cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)
      );
    }

    const fsAlbums = albumsSnap
      ? albumsSnap.docs.map((d) => cleanAlbumDoc(d.id, d.data() as Record<string, unknown>))
      : [];
    const fsArtists = artistsSnap.docs.map((d) =>
      cleanArtistDoc(d.id, d.data() as Record<string, unknown>)
    );
    const fsReviews = reviewsSnap.docs.map((d) =>
      cleanReviewDoc(d.id, d.data() as Record<string, unknown>)
    );
    const fsFavorites = favSnap
      ? favSnap.docs.map((d) => cleanFavoriteDoc(d.id, d.data() as Record<string, unknown>))
      : [];
    const fsHistory = histSnap
      ? histSnap.docs.map((d) => cleanListenHistoryDoc(d.id, d.data() as Record<string, unknown>))
      : [];

    const serverData =
      serverRes && serverRes.ok
        ? ((await serverRes.json().catch(() => ({}))) as Partial<CatalogResponse>)
        : {};

    const serverSongs = Array.isArray(serverData.songs)
      ? serverData.songs.filter((s) => s.uploadedByRole && s.uploadedByRole !== 'seed')
      : [];
    const serverAlbums = Array.isArray(serverData.albums)
      ? serverData.albums.filter((al) => !INITIAL_ALBUMS.some((ia) => ia.id === al.id))
      : [];
    const serverPlaylists = Array.isArray(serverData.playlists)
      ? serverData.playlists.filter((p) => !INITIAL_PLAYLISTS.some((ip) => ip.id === p.id))
      : [];
    const serverPodcasts = Array.isArray(serverData.podcasts)
      ? serverData.podcasts.filter((p) => !INITIAL_PODCASTS.some((ip) => ip.id === p.id))
      : [];
    const serverArtists = Array.isArray(serverData.artists)
      ? serverData.artists.filter((a) => !INITIAL_ARTISTS.some((ia) => ia.id === a.id))
      : [];
    const serverReviews = Array.isArray(serverData.reviews) ? serverData.reviews : [];

    const combinedSongs = mergeById(fsSongs, serverSongs);
    const combinedAlbums = mergeById(fsAlbums, serverAlbums);
    const combinedPlaylists = mergeById(fsPlaylists, serverPlaylists);
    const combinedPodcasts = mergeById(fsPodcasts, serverPodcasts);
    const combinedArtists = mergeById(fsArtists, serverArtists);
    const combinedReviews = mergeById(fsReviews, serverReviews).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    const seedVersion = seedSnap.exists() ? Number(seedSnap.data()?.version || 40) : 0;
    const isSeededV41 = seedVersion >= 41;
    const merged = mergeSeedCatalogIfNotSeeded(
      combinedSongs,
      combinedAlbums,
      combinedPlaylists,
      combinedPodcasts,
      combinedArtists,
      isSeededV41
    );

    if (currentUser && isAdmin && seedVersion < 41) {
      void seedInitialCatalogIfAdmin(currentUser);
    } else if (!currentUser && serverData.user) {
      currentUser = serverData.user;
      activeServerUser = serverData.user;
    } else if (!currentUser) {
      activeServerUser = null;
    }

    const combinedFavorites =
      fbUid ? fsFavorites : Array.isArray(serverData.favorites) ? serverData.favorites : [];
    const combinedHistory = (
      fbUid ? fsHistory : Array.isArray(serverData.listenHistory) ? serverData.listenHistory : []
    ).sort((a, b) => b.playedAt.localeCompare(a.playedAt));

    const playlistSongs: PlaylistSong[] = merged.playlists.flatMap((pl) =>
      pl.songIds.map((songId, position) => ({
        id: `${pl.id}__${songId}__${position}`,
        playlistId: pl.id,
        songId,
        position,
        ownerUserId: pl.curatorUserId || 'seed',
        visibility: pl.visibility || 'public',
        addedAt: pl.createdAt,
      }))
    );

    const communityMembers: CommunityMember[] = Array.isArray(serverData.communityMembers)
      ? serverData.communityMembers
      : [];

    return {
      songs: merged.songs,
      albums: merged.albums,
      playlists: merged.playlists,
      playlistSongs,
      favorites: combinedFavorites,
      podcasts: merged.podcasts,
      listenHistory: combinedHistory,
      artists: merged.artists,
      reviews: combinedReviews,
      communityMembers,
      adminClaimed: Boolean(serverData.adminClaimed),
      hasEnvAdminPasscode: Boolean(serverData.hasEnvAdminPasscode),
      user: currentUser,
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{"error":')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.LIST, 'songs');
  }
}

export function subscribeAuthenticatedCatalog(
  currentUser: User | null,
  onUpdate: (data: {
    songs: Song[];
    albums: Album[];
    playlists: Playlist[];
    podcasts: Podcast[];
    artists: Artist[];
    reviews: ReviewItem[];
  }) => void
): () => void {
  if (!isFirebaseVerifiedUser() || !currentUser || !auth.currentUser) return () => {};

  const isAdmin = currentUser.role === 'admin';
  const uid = auth.currentUser.uid;

  let isSeededV41 = false;
  let pubSongs: Song[] = [];
  let mySongs: Song[] = [];
  let latestAlbums: Album[] = [];
  let pubPlaylists: Playlist[] = [];
  let myPlaylists: Playlist[] = [];
  let pubPodcasts: Podcast[] = [];
  let myPodcasts: Podcast[] = [];
  let latestArtists: Artist[] = [];
  let latestReviews: ReviewItem[] = [];

  const emit = () => {
    const merged = mergeSeedCatalogIfNotSeeded(
      mergeById(mySongs, pubSongs),
      latestAlbums,
      mergeById(myPlaylists, pubPlaylists),
      mergeById(myPodcasts, pubPodcasts),
      latestArtists,
      isSeededV41
    );
    onUpdate({
      songs: merged.songs,
      albums: merged.albums,
      playlists: merged.playlists,
      podcasts: merged.podcasts,
      artists: merged.artists,
      reviews: latestReviews,
    });
  };

  void getDoc(doc(db, 'meta', 'seedState'))
    .then((snap) => {
      isSeededV41 = snap.exists() && Number(snap.data()?.version || 40) >= 41;
      emit();
    })
    .catch(() => {});

  const unsubs: Array<() => void> = [];

  if (isAdmin) {
    unsubs.push(
      onSnapshot(
        collection(db, 'songs'),
        (snap) => {
          pubSongs = snap.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>));
          mySongs = [];
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'songs')
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, 'playlists'),
        (snap) => {
          pubPlaylists = snap.docs.map((d) =>
            cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)
          );
          myPlaylists = [];
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'playlists')
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, 'podcasts'),
        (snap) => {
          pubPodcasts = snap.docs.map((d) =>
            cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)
          );
          myPodcasts = [];
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'podcasts')
      )
    );
  } else {
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'songs'),
          where('visibility', '==', 'public'),
          where('approvalStatus', '==', 'approved')
        ),
        (snap) => {
          pubSongs = snap.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>));
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'songs')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'songs'), where('uploadedByUserId', '==', uid)),
        (snap) => {
          mySongs = snap.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>));
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'songs')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'playlists'), where('visibility', '==', 'public')),
        (snap) => {
          pubPlaylists = snap.docs.map((d) =>
            cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)
          );
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'playlists')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'playlists'), where('curatorUserId', '==', uid)),
        (snap) => {
          myPlaylists = snap.docs.map((d) =>
            cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)
          );
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'playlists')
      )
    );
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'podcasts'),
          where('visibility', '==', 'public'),
          where('approvalStatus', '==', 'approved')
        ),
        (snap) => {
          pubPodcasts = snap.docs.map((d) =>
            cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)
          );
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'podcasts')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'podcasts'), where('uploadedByUserId', '==', uid)),
        (snap) => {
          myPodcasts = snap.docs.map((d) =>
            cleanPodcastDoc(d.id, d.data() as Record<string, unknown>)
          );
          emit();
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'podcasts')
      )
    );
  }

  unsubs.push(
    onSnapshot(
      collection(db, 'albums'),
      (snap) => {
        latestAlbums = snap.docs.map((d) =>
          cleanAlbumDoc(d.id, d.data() as Record<string, unknown>)
        );
        emit();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'albums')
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'artists'),
      (snap) => {
        latestArtists = snap.docs.map((d) =>
          cleanArtistDoc(d.id, d.data() as Record<string, unknown>)
        );
        emit();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'artists')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'reviews'), orderBy('createdAt', 'desc')),
      (snap) => {
        latestReviews = snap.docs.map((d) =>
          cleanReviewDoc(d.id, d.data() as Record<string, unknown>)
        );
        emit();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'reviews')
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function listenToAuthChanges(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser || !fbUser.emailVerified) {
      // Preserve active server-authenticated session if user signed in with username + password
      callback(activeServerUser);
      return;
    }
    try {
      const profile = await syncFirebaseUserProfile(fbUser);
      activeServerUser = null;
      if (profile.role === 'admin') {
        await seedInitialCatalogIfAdmin(profile);
      }
      callback(profile);
    } catch {
      callback(activeServerUser);
    }
  });
}

export async function loginWithGoogle(): Promise<{ user: User }> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    serverAuthToken = null;
    activeServerUser = null;
    const user = await syncFirebaseUserProfile(cred.user);
    if (user.role === 'admin') {
      await seedInitialCatalogIfAdmin(user);
    }
    return { user };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Bạn đã đóng cửa sổ đăng nhập Google.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Trình duyệt đang chặn cửa sổ bật lên. Vui lòng cho phép popup để đăng nhập Google.');
    }
    if (err instanceof Error && err.message.startsWith('{"error":')) {
      throw err;
    }
    throw new Error(err instanceof Error ? err.message : 'Không thể đăng nhập bằng Google.');
  }
}

export async function registerAccount(payload: {
  username: string;
  email?: string;
  password: string;
  displayName: string;
  role: 'listener' | 'artist';
  artistBio?: string;
}): Promise<{ user: User }> {
  const res = await serverFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: User;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Đăng ký tài khoản thất bại.');
  }
  if (data.token) serverAuthToken = data.token;
  activeServerUser = data.user;
  return { user: data.user };
}

export async function loginAccount(payload: {
  username?: string;
  displayName?: string;
  identifier?: string;
  password: string;
}): Promise<{ user: User }> {
  const res = await serverFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: User;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Đăng nhập thất bại.');
  }
  if (data.token) serverAuthToken = data.token;
  activeServerUser = data.user;
  return { user: data.user };
}

export async function claimAdminAccess(payload: {
  email: string;
  displayName: string;
  passcode: string;
}): Promise<{ user: User }> {
  const res = await serverFetch('/api/auth/claim-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: User;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Không thể kích hoạt tài khoản quản trị viên.');
  }
  if (data.token) serverAuthToken = data.token;
  activeServerUser = data.user;
  return { user: data.user };
}

export async function loginAdminAccess(payload: { passcode: string }): Promise<{ user: User }> {
  const res = await serverFetch('/api/auth/login-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: User;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Mật khẩu quản trị viên không đúng.');
  }
  if (data.token) serverAuthToken = data.token;
  activeServerUser = data.user;
  return { user: data.user };
}

export async function updateAccountProfile(payload: {
  username?: string;
  displayName?: string;
  role?: 'listener' | 'artist';
  artistBio?: string;
}): Promise<User> {
  if (isFirebaseVerifiedUser() && auth.currentUser) {
    const fbUser = auth.currentUser;
    const uid = fbUser.uid;
    const updates: Record<string, unknown> = {};
    const pubUpdates: Record<string, unknown> = {};

    if (typeof payload.username === 'string' && payload.username.trim()) {
      const cleanUsername = payload.username.normalize('NFC').trim().toLowerCase().slice(0, 60);
      if (cleanUsername.length < 3) {
        throw new Error('Tên tài khoản cần ít nhất 3 ký tự.');
      }
      updates.username = cleanUsername;
      pubUpdates.username = cleanUsername;
    }
    if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
      const cleanDisplay = payload.displayName.normalize('NFC').trim().slice(0, 80);
      updates.displayName = cleanDisplay;
      pubUpdates.displayName = cleanDisplay;
      await updateProfile(fbUser, { displayName: cleanDisplay }).catch(() => {});
    }
    if (payload.role === 'listener' || payload.role === 'artist') {
      updates.role = payload.role;
      pubUpdates.role = payload.role;
    }
    if (typeof payload.artistBio === 'string') {
      updates.artistBio = payload.artistBio.normalize('NFC').trim().slice(0, 400);
    }

    try {
      if (Object.keys(updates).length > 0) {
        await updateDoc(doc(db, 'users', uid), updates);
      }
      if (Object.keys(pubUpdates).length > 0) {
        await updateDoc(doc(db, 'publicUsers', uid), pubUpdates);
      }
      return await syncFirebaseUserProfile(fbUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }

  if (activeServerUser) {
    const res = await serverFetch('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { user?: User; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Không thể cập nhật thông tin tài khoản.');
    }
    activeServerUser = data.user;
    return data.user;
  }

  throw new Error('Vui lòng đăng nhập để cập nhật hồ sơ.');
}

export async function switchUserRole(nextRole: 'listener' | 'artist'): Promise<User> {
  return updateAccountProfile({ role: nextRole });
}

export async function logoutAccount(): Promise<void> {
  serverAuthToken = null;
  activeServerUser = null;
  await Promise.all([
    signOut(auth).catch(() => {}),
    serverFetch('/api/auth/logout', { method: 'POST' }).catch(() => {}),
  ]);
}

export async function createSong(payload: {
  title: string;
  artistName: string;
  albumId?: string;
  albumName?: string;
  sourceUrl: string;
  embedUrl: string;
  coverUrl: string;
  genre: Song['genre'];
  mood: Song['mood'];
  bpm?: number;
  durationSec?: number;
  description: string;
  lyrics?: string;
  isOriginalGroupWork?: boolean;
  visibility?: ContentVisibility;
}): Promise<{ song: Song; artist?: Artist }> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để đăng bài hát lên MUSE.');
    }
    const res = await serverFetch('/api/songs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      song?: Song;
      artist?: Artist;
      error?: string;
    };
    if (!res.ok || !data.song) {
      throw new Error(data.error || 'Không thể tải bài hát lên.');
    }
    return { song: data.song, artist: data.artist };
  }

  const fbUser = auth.currentUser;
  const currentUser = await syncFirebaseUserProfile(fbUser);

  const cleanTitle = payload.title.normalize('NFC').trim().slice(0, 140);
  const cleanArtist = payload.artistName.normalize('NFC').trim().slice(0, 100);
  const cleanSource = payload.sourceUrl.trim().slice(0, 600);
  const cleanEmbedInput = (payload.embedUrl || '').trim().slice(0, 700);
  const cleanCover =
    payload.coverUrl && payload.coverUrl.trim() && isValidMediaUrlString(payload.coverUrl.trim())
      ? payload.coverUrl.trim().slice(0, 600)
      : 'svg-preset:rose';
  const cleanDesc =
    payload.description.normalize('NFC').trim().slice(0, 1000) ||
    'Bản thu độc lập vừa được chia sẻ trên MUSE.';
  const cleanLyrics = payload.lyrics ? payload.lyrics.normalize('NFC').trim().slice(0, 6000) : '';

  if (!cleanTitle || !cleanArtist || !cleanSource) {
    throw new Error('Tên bài hát, tên nghệ sĩ và nguồn nhạc không được để trống.');
  }
  if (!isValidMediaUrlString(cleanSource)) {
    throw new Error('Link bài hát không hợp lệ.');
  }
  const parsed = parseMusicSourceUrl(cleanSource, cleanEmbedInput);
  if (!hasPlayableSource(parsed) || !isValidMediaUrlString(parsed.embedUrl)) {
    throw new Error('Vui lòng tải tệp MP3 hoặc cung cấp link YouTube, SoundCloud thực tế.');
  }

  const safeGenre: Genre = ALLOWED_GENRES.includes(payload.genre) ? payload.genre : 'Indie Pop';
  const safeMood: Mood = ALLOWED_MOODS.includes(payload.mood) ? payload.mood : 'Chill đêm khuya';
  const safeBpm =
    payload.bpm !== undefined &&
    Number.isFinite(payload.bpm) &&
    payload.bpm >= 45 &&
    payload.bpm <= 220
      ? Math.round(payload.bpm)
      : undefined;
  const safeDuration =
    payload.durationSec &&
    Number.isFinite(payload.durationSec) &&
    payload.durationSec >= 10 &&
    payload.durationSec <= 1800
      ? Math.round(payload.durationSec)
      : 215;

  let artistId = '';
  let createdArtist: Artist | undefined;
  try {
    const artistsSnap = await getDocs(collection(db, 'artists'));
    const existingArtists = artistsSnap.docs.map((d) =>
      cleanArtistDoc(d.id, d.data() as Record<string, unknown>)
    );
    const matched =
      existingArtists.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase()) ||
      INITIAL_ARTISTS.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());

    if (matched) {
      artistId = matched.id;
    } else {
      artistId = slugifyId('artist', cleanArtist);
      createdArtist = {
        id: artistId,
        name: cleanArtist,
        roleLabel: payload.isOriginalGroupWork
          ? 'Tác giả / Cover Nhóm MUSE'
          : 'Nghệ sĩ độc lập · Việt Nam',
        city: 'Việt Nam',
        bio: `${cleanArtist} — nghệ sĩ góp mặt trên nền tảng nhạc Việt độc lập MUSE.`,
        avatarUrl: cleanCover,
        followers: 1,
        verifiedIndie: currentUser.role === 'admin',
      };
      await setDoc(doc(db, 'artists', artistId), {
        ...createdArtist,
        ownerUserId: fbUser.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'artists');
  }

  const safeVisibility: ContentVisibility = payload.visibility === 'private' ? 'private' : 'public';
  const approvalStatus: ApprovalStatus = currentUser.role === 'admin' ? 'approved' : 'pending';
  const songId = slugifyId('song', cleanTitle);
  const releaseDate = new Date().toISOString().slice(0, 10);

  const songDocPayload: Record<string, unknown> = {
    id: songId,
    title: cleanTitle,
    artistId,
    artistName: cleanArtist,
    sourceUrl: cleanSource,
    embedUrl: parsed.embedUrl.slice(0, 700),
    sourceType: parsed.sourceType,
    coverUrl: cleanCover,
    genre: safeGenre,
    mood: safeMood,
    durationSec: safeDuration,
    description: cleanDesc,
    isOriginalGroupWork: Boolean(payload.isOriginalGroupWork),
    plays: 0,
    musePlays: 0,
    likes: 0,
    releaseDate,
    isNewRelease: true,
    isTrending: false,
    visibility: safeVisibility,
    approvalStatus,
    uploadedByUserId: fbUser.uid,
    uploadedByRole: currentUser.role,
    createdAt: serverTimestamp(),
  };
  if (payload.albumId) songDocPayload.albumId = payload.albumId.slice(0, 128);
  if (payload.albumName) songDocPayload.albumName = payload.albumName.normalize('NFC').trim().slice(0, 140);
  if (safeBpm) songDocPayload.bpm = safeBpm;
  if (cleanLyrics) songDocPayload.lyrics = cleanLyrics;

  try {
    await setDoc(doc(db, 'songs', songId), songDocPayload);
    if (payload.albumId && currentUser.role === 'admin') {
      const alRef = doc(db, 'albums', payload.albumId);
      const alSnap = await getDoc(alRef).catch(() => null);
      if (alSnap && alSnap.exists()) {
        const curIds = Array.isArray(alSnap.data().songIds) ? alSnap.data().songIds.map(String) : [];
        if (!curIds.includes(songId)) {
          await updateDoc(alRef, { songIds: [...curIds, songId] }).catch(() => {});
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `songs/${songId}`);
  }

  const createdSong: Song = {
    id: songId,
    title: cleanTitle,
    artistId,
    artistName: cleanArtist,
    ...(payload.albumId ? { albumId: payload.albumId } : {}),
    ...(payload.albumName ? { albumName: payload.albumName } : {}),
    sourceUrl: cleanSource,
    embedUrl: parsed.embedUrl,
    sourceType: parsed.sourceType,
    coverUrl: cleanCover,
    genre: safeGenre,
    mood: safeMood,
    ...(safeBpm ? { bpm: safeBpm } : {}),
    durationSec: safeDuration,
    description: cleanDesc,
    lyrics: cleanLyrics || undefined,
    isOriginalGroupWork: Boolean(payload.isOriginalGroupWork),
    plays: 0,
    musePlays: 0,
    likes: 0,
    releaseDate,
    isNewRelease: true,
    isTrending: false,
    visibility: safeVisibility,
    approvalStatus,
    uploadedByUserId: fbUser.uid,
    uploadedByRole: currentUser.role,
    createdAt: new Date().toISOString(),
  };

  return { song: createdSong, artist: createdArtist };
}

export async function updateSongAdmin(
  songId: string,
  updates: {
    title?: string;
    artistName?: string;
    albumId?: string;
    albumName?: string;
    sourceUrl?: string;
    embedUrl?: string;
    coverUrl?: string;
    genre?: Genre;
    mood?: Mood;
    bpm?: number | null;
    durationSec?: number;
    description?: string;
    lyrics?: string;
    visibility?: ContentVisibility;
    approvalStatus?: ApprovalStatus;
    isTrending?: boolean;
    isNewRelease?: boolean;
  }
): Promise<Song> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) throw new Error('Vui lòng đăng nhập bằng tài khoản Quản trị viên.');
    const res = await serverFetch(`/api/songs/${encodeURIComponent(songId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = (await res.json().catch(() => ({}))) as { song?: Song; error?: string };
    if (!res.ok || !data.song) {
      throw new Error(data.error || 'Không thể cập nhật bài hát.');
    }
    return data.song;
  }

  const songRef = doc(db, 'songs', songId);
  try {
    const snap = await getDoc(songRef);
    if (!snap.exists()) {
      throw new Error('Không tìm thấy bài hát trên cơ sở dữ liệu.');
    }
    const existing = cleanSongDoc(snap.id, snap.data() as Record<string, unknown>);
    const nextPatch: Record<string, unknown> = {};

    if (typeof updates.title === 'string' && updates.title.trim()) {
      nextPatch.title = updates.title.normalize('NFC').trim().slice(0, 140);
    }
    if (typeof updates.artistName === 'string' && updates.artistName.trim()) {
      nextPatch.artistName = updates.artistName.normalize('NFC').trim().slice(0, 100);
    }
    if (updates.albumId !== undefined) {
      nextPatch.albumId = updates.albumId || '';
    }
    if (updates.albumName !== undefined) {
      nextPatch.albumName = updates.albumName.normalize('NFC').trim().slice(0, 140);
    }
    if (typeof updates.sourceUrl === 'string' && updates.sourceUrl.trim()) {
      const parsed = parseMusicSourceUrl(updates.sourceUrl.trim(), updates.embedUrl);
      if (!hasPlayableSource(parsed)) {
        throw new Error('Nguồn âm thanh phải là tệp MP3 hoặc link YouTube/SoundCloud hợp lệ.');
      }
      nextPatch.sourceUrl = updates.sourceUrl.trim().slice(0, 600);
      nextPatch.embedUrl = parsed.embedUrl.slice(0, 700);
      nextPatch.sourceType = parsed.sourceType;
    }
    if (typeof updates.coverUrl === 'string' && isValidMediaUrlString(updates.coverUrl.trim())) {
      nextPatch.coverUrl = updates.coverUrl.trim().slice(0, 600);
    }
    if (updates.genre && ALLOWED_GENRES.includes(updates.genre)) nextPatch.genre = updates.genre;
    if (updates.mood && ALLOWED_MOODS.includes(updates.mood)) nextPatch.mood = updates.mood;
    if (updates.bpm === null) {
      nextPatch.bpm = 0;
    } else if (typeof updates.bpm === 'number' && updates.bpm >= 45 && updates.bpm <= 220) {
      nextPatch.bpm = Math.round(updates.bpm);
    }
    if (
      typeof updates.durationSec === 'number' &&
      updates.durationSec >= 10 &&
      updates.durationSec <= 1800
    ) {
      nextPatch.durationSec = Math.round(updates.durationSec);
    }
    if (typeof updates.description === 'string') {
      nextPatch.description =
        updates.description.normalize('NFC').trim().slice(0, 1000) || existing.description;
    }
    if (typeof updates.lyrics === 'string') {
      nextPatch.lyrics = updates.lyrics.normalize('NFC').trim().slice(0, 6000);
    }
    if (updates.visibility === 'public' || updates.visibility === 'private') {
      nextPatch.visibility = updates.visibility;
    }
    if (
      updates.approvalStatus === 'approved' ||
      updates.approvalStatus === 'pending' ||
      updates.approvalStatus === 'rejected'
    ) {
      nextPatch.approvalStatus = updates.approvalStatus;
    }
    if (typeof updates.isTrending === 'boolean') nextPatch.isTrending = updates.isTrending;
    if (typeof updates.isNewRelease === 'boolean') nextPatch.isNewRelease = updates.isNewRelease;

    // Preserve required fields cleanly by filtering empty optional strings if needed
    if (nextPatch.albumId === '') delete nextPatch.albumId;
    await updateDoc(songRef, nextPatch);
    const refreshed = await getDoc(songRef);
    return cleanSongDoc(songId, refreshed.data() as Record<string, unknown>);
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{"error":')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `songs/${songId}`);
  }
}

export async function deleteSong(songId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để xóa bài hát.');
    }
    const res = await serverFetch(`/api/songs/${encodeURIComponent(songId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Không thể xóa bài hát.');
    }
    return;
  }

  try {
    await deleteDoc(doc(db, 'songs', songId));
    const revsSnap = await getDocs(
      query(collection(db, 'reviews'), where('targetType', '==', 'song'), where('targetId', '==', songId))
    );
    for (const r of revsSnap.docs) {
      await deleteDoc(r.ref).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `songs/${songId}`);
  }
}

export async function toggleFavoriteSong(
  songId: string
): Promise<{ favoriteSongIds: string[]; likes: number }> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để lưu bài hát yêu thích vào tài khoản.');
    }
    const res = await serverFetch(`/api/favorites/${encodeURIComponent(songId)}`, {
      method: 'POST',
    });
    const data = (await res.json().catch(() => ({}))) as {
      favoriteSongIds?: string[];
      likes?: number;
      error?: string;
    };
    if (!res.ok || !Array.isArray(data.favoriteSongIds)) {
      throw new Error(data.error || 'Không thể cập nhật yêu thích.');
    }
    activeServerUser = { ...activeServerUser, favoriteSongIds: data.favoriteSongIds };
    return { favoriteSongIds: data.favoriteSongIds, likes: Number(data.likes) || 0 };
  }

  const fbUser = auth.currentUser;
  const userRef = doc(db, 'users', fbUser.uid);
  const songRef = doc(db, 'songs', songId);
  const favId = `${fbUser.uid}__${songId}`;
  const favRef = doc(db, 'favorites', favId);

  try {
    const [userSnap, songSnap] = await Promise.all([getDoc(userRef), getDoc(songRef)]);
    const userData = userSnap.data() as { favoriteSongIds?: string[] } | undefined;
    const currentFavs = Array.isArray(userData?.favoriteSongIds) ? userData.favoriteSongIds : [];
    const exists = currentFavs.includes(songId);
    const nextFavs = exists
      ? currentFavs.filter((id) => id !== songId)
      : [songId, ...currentFavs].slice(0, 500);

    await updateDoc(userRef, { favoriteSongIds: nextFavs });

    if (exists) {
      await deleteDoc(favRef).catch(() => {});
    } else {
      await setDoc(favRef, {
        id: favId,
        userId: fbUser.uid,
        songId,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }

    let nextLikes = 0;
    if (songSnap.exists()) {
      const currentLikes = Number((songSnap.data() as { likes?: number }).likes) || 0;
      nextLikes = exists ? Math.max(0, currentLikes - 1) : currentLikes + 1;
      await updateDoc(songRef, { likes: nextLikes }).catch(() => {});
    }

    return { favoriteSongIds: nextFavs, likes: nextLikes };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${fbUser.uid}`);
  }
}

export async function recordListenHistory(payload: {
  itemId: string;
  itemType: 'song' | 'podcast';
  title: string;
  artistName: string;
  coverUrl: string;
}): Promise<ListenHistoryEntry | null> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) return null;
    const res = await serverFetch('/api/listen-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (!res || !res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { entry?: ListenHistoryEntry };
    return data.entry || null;
  }

  const fbUser = auth.currentUser;
  const entryId = slugifyId('hist', payload.itemId);
  const cover = isValidMediaUrlString(payload.coverUrl) ? payload.coverUrl.slice(0, 600) : 'svg-preset:rose';
  try {
    await setDoc(doc(db, 'listenHistory', entryId), {
      id: entryId,
      userId: fbUser.uid,
      itemId: payload.itemId.slice(0, 128),
      itemType: payload.itemType,
      title: payload.title.normalize('NFC').trim().slice(0, 160),
      artistName: payload.artistName.normalize('NFC').trim().slice(0, 120),
      coverUrl: cover,
      playedAt: serverTimestamp(),
    });
    return {
      id: entryId,
      userId: fbUser.uid,
      itemId: payload.itemId,
      itemType: payload.itemType,
      title: payload.title,
      artistName: payload.artistName,
      coverUrl: cover,
      playedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function clearListenHistory(): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) return;
    await serverFetch('/api/listen-history', { method: 'DELETE' });
    return;
  }

  const uid = auth.currentUser.uid;
  try {
    const snap = await getDocs(query(collection(db, 'listenHistory'), where('userId', '==', uid)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'listenHistory');
  }
}

export async function recordSongPlay(songId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    void serverFetch(`/api/songs/${encodeURIComponent(songId)}/play`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => {});
    return;
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  try {
    const songRef = doc(db, 'songs', songId);
    const songSnap = await getDoc(songRef);
    if (!songSnap.exists()) {
      void serverFetch(`/api/songs/${encodeURIComponent(songId)}/play`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }).catch(() => {});
      return;
    }

    const songData = songSnap.data() as { plays?: number; musePlays?: number };
    const currentPlays = Number(songData.plays) || 0;
    const currentMusePlays = Number(songData.musePlays) || 0;
    await updateDoc(songRef, {
      plays: currentPlays + 1,
      musePlays: currentMusePlays + 1,
    }).catch(() => {});

    const dayRef = doc(db, 'analyticsDaily', todayKey);
    const daySnap = await getDoc(dayRef).catch(() => null);
    if (daySnap && daySnap.exists()) {
      const plays = Number((daySnap.data() as { plays?: number }).plays) || 0;
      await updateDoc(dayRef, { plays: plays + 1 }).catch(() => {});
    } else {
      await setDoc(dayRef, { dateKey: todayKey, visits: 0, plays: 1 }).catch(() => {});
    }
  } catch {
    // Analytics should never interrupt playback
  }
}

export async function recordPodcastPlay(podcastId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    void serverFetch(`/api/podcasts/${encodeURIComponent(podcastId)}/play`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }).catch(() => {});
    return;
  }
  const todayKey = new Date().toISOString().slice(0, 10);
  try {
    const podRef = doc(db, 'podcasts', podcastId);
    const snap = await getDoc(podRef);
    if (!snap.exists()) {
      void serverFetch(`/api/podcasts/${encodeURIComponent(podcastId)}/play`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }).catch(() => {});
      return;
    }

    const podData = snap.data() as { plays?: number; musePlays?: number };
    const plays = Number(podData.plays) || 0;
    const musePlays = Number(podData.musePlays) || 0;
    await updateDoc(podRef, {
      plays: plays + 1,
      musePlays: musePlays + 1,
    }).catch(() => {});

    const dayRef = doc(db, 'analyticsDaily', todayKey);
    const daySnap = await getDoc(dayRef).catch(() => null);
    if (daySnap && daySnap.exists()) {
      const dayPlays = Number((daySnap.data() as { plays?: number }).plays) || 0;
      await updateDoc(dayRef, { plays: dayPlays + 1 }).catch(() => {});
    } else {
      await setDoc(dayRef, { dateKey: todayKey, visits: 0, plays: 1 }).catch(() => {});
    }
  } catch {
    // Non-blocking
  }
}

export async function recordPlatformVisit(): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    void serverFetch('/api/analytics/visit', { method: 'POST' }).catch(() => {});
    return;
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  try {
    const dayRef = doc(db, 'analyticsDaily', todayKey);
    const daySnap = await getDoc(dayRef).catch(() => null);
    if (daySnap && daySnap.exists()) {
      const visits = Number((daySnap.data() as { visits?: number }).visits) || 0;
      await updateDoc(dayRef, { visits: visits + 1 }).catch(() => {});
    } else {
      await setDoc(dayRef, { dateKey: todayKey, visits: 1, plays: 0 }).catch(() => {});
    }
  } catch {
    // Analytics must not block boot
  }
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const fbUser = auth.currentUser;
  const firebaseVerified = Boolean(fbUser && fbUser.emailVerified);

  if (!firebaseVerified) {
    const res = await serverFetch('/api/admin/stats');
    const data = (await res.json().catch(() => ({}))) as AdminStats & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Chỉ Quản trị viên mới có quyền xem thống kê hệ thống.');
    }
    return data;
  }

  try {
    const idToken = await fbUser!.getIdToken().catch(() => '');
    const [
      songsSnap,
      podcastsSnap,
      playlistsSnap,
      artistsSnap,
      publicUsersSnap,
      adminsSnap,
      analyticsSnap,
      serverStatsRes,
    ] = await Promise.all([
      getDocs(collection(db, 'songs')),
      getDocs(collection(db, 'podcasts')).catch(() => null),
      getDocs(collection(db, 'playlists')),
      getDocs(collection(db, 'artists')),
      getDocs(collection(db, 'publicUsers')),
      getDocs(collection(db, 'admins')).catch(() => null),
      getDocs(collection(db, 'analyticsDaily')),
      serverFetch('/api/admin/stats', {
        headers: idToken ? { 'X-Firebase-Id-Token': idToken } : undefined,
      }).catch(() => null),
    ]);

    const serverStats =
      serverStatsRes && serverStatsRes.ok
        ? ((await serverStatsRes.json().catch(() => null)) as AdminStats | null)
        : null;

    const songs = songsSnap.docs.map((d) => cleanSongDoc(d.id, d.data() as Record<string, unknown>));
    const podcasts = podcastsSnap
      ? podcastsSnap.docs.map((d) => cleanPodcastDoc(d.id, d.data() as Record<string, unknown>))
      : [];
    const playlists = playlistsSnap.docs.map((d) =>
      cleanPlaylistDoc(d.id, d.data() as Record<string, unknown>)
    );
    const artists = artistsSnap.docs.map((d) =>
      cleanArtistDoc(d.id, d.data() as Record<string, unknown>)
    );

    const adminRecordMap = new Map<string, { email?: string }>();
    if (adminsSnap) {
      adminsSnap.docs.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        adminRecordMap.set(d.id, {
          email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : undefined,
        });
      });
    }

    const fsUsers: AdminStats['registrations']['recentUsers'] = publicUsersSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const adminEntry = adminRecordMap.get(d.id);
      const isPrimary = Boolean(adminEntry?.email === BOOTSTRAPPED_ADMIN_EMAIL);
      const role: User['role'] = adminEntry
        ? 'admin'
        : ((data.role as User['role']) || 'listener');
      return {
        id: d.id,
        username: typeof data.username === 'string' ? data.username : undefined,
        displayName: String(data.displayName || 'Thành viên MUSE'),
        role,
        createdAt: toIsoString(data.createdAt),
        isPrimaryAdmin: isPrimary,
      };
    });

    // Merge server-registered users (username + displayName + password) into Firestore & Admin view
    const userMap = new Map<string, AdminStats['registrations']['recentUsers'][number]>();
    for (const u of fsUsers) {
      userMap.set(u.id, u);
    }

    const serverRecent = serverStats?.registrations?.recentUsers || [];
    for (const su of serverRecent) {
      const existingFs = userMap.get(su.id);
      userMap.set(su.id, {
        ...su,
        isPrimaryAdmin: Boolean(su.isPrimaryAdmin || existingFs?.isPrimaryAdmin),
      });
      if (!existingFs) {
        void setDoc(doc(db, 'publicUsers', su.id), {
          id: su.id,
          ...(su.username ? { username: su.username.slice(0, 60) } : {}),
          displayName: su.displayName.slice(0, 80),
          role: su.role,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      } else if (existingFs.role !== su.role || existingFs.displayName !== su.displayName) {
        void updateDoc(doc(db, 'publicUsers', su.id), {
          ...(su.username ? { username: su.username.slice(0, 60) } : {}),
          displayName: su.displayName.slice(0, 80),
          role: su.role,
        }).catch(() => {});
      }
    }

    const users = Array.from(userMap.values());

    const dailyMap = new Map<string, { visits: number; plays: number }>();
    let totalVisits = 0;
    analyticsSnap.docs.forEach((d) => {
      const data = d.data() as { dateKey?: string; visits?: number; plays?: number };
      const visits = Number(data.visits) || 0;
      const plays = Number(data.plays) || 0;
      totalVisits += visits;
      if (data.dateKey) {
        dailyMap.set(data.dateKey, { visits, plays });
      }
    });

    if (serverStats?.visits) {
      totalVisits += serverStats.visits.totalVisits || 0;
      for (const d of serverStats.visits.last7Days || []) {
        const current = dailyMap.get(d.date) || { visits: 0, plays: 0 };
        dailyMap.set(d.date, {
          visits: current.visits + (d.visits || 0),
          plays: current.plays + (d.plays || 0),
        });
      }
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const last7Days: AdminStats['visits']['last7Days'] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const dayLabel = `${key.slice(8, 10)}/${key.slice(5, 7)}`;
      const entry = dailyMap.get(key) || { visits: 0, plays: 0 };
      const regCount = users.filter((u) => u.createdAt.slice(0, 10) === key).length;
      last7Days.push({
        date: key,
        label: i === 0 ? 'Hôm nay' : dayLabel,
        visits: entry.visits,
        plays: entry.plays,
        registrations: regCount,
      });
    }

    // Compute genuine MUSE-only play statistics (zero fake seed/external plays)
    const serverSongMusePlaysById = serverStats?.content?.songMusePlaysById || {};
    const fsSongIdSet = new Set(songs.map((s) => s.id));

    const songsWithRealMusePlays = songs.map((s) => ({
      ...s,
      realMusePlays: (s.musePlays || 0) + (serverSongMusePlaysById[s.id] || 0),
    }));

    const extraServerSongPlays = Object.entries(serverSongMusePlaysById)
      .filter(([id]) => !fsSongIdSet.has(id))
      .reduce((sum, [, count]) => sum + (Number(count) || 0), 0);

    const fsPodcastMusePlays = podcasts.reduce((sum, p) => sum + (p.musePlays || 0), 0);
    const serverPodcastMusePlays = serverStats?.content?.podcastMusePlays || 0;
    const totalPodcastMusePlays = fsPodcastMusePlays + serverPodcastMusePlays;

    const totalPlays =
      songsWithRealMusePlays.reduce((sum, s) => sum + s.realMusePlays, 0) +
      extraServerSongPlays +
      totalPodcastMusePlays;

    const totalLikes = songs.reduce((sum, s) => sum + (s.likes || 0), 0);
    const communityUploadedSongs = songs.filter(
      (s) => s.uploadedByRole && s.uploadedByRole !== 'seed'
    ).length;
    const originalGroupSongs = songs.filter((s) => s.isOriginalGroupWork).length;

    const serverTopExtra = (serverStats?.content?.topSongs || []).filter(
      (s) => !fsSongIdSet.has(s.id) && s.plays > 0
    );

    const topSongs = [
      ...songsWithRealMusePlays
        .filter((s) => s.realMusePlays > 0)
        .map((s) => ({
          id: s.id,
          title: s.title,
          artistName: s.artistName,
          genre: s.genre,
          plays: s.realMusePlays,
          likes: s.likes,
          sourceType: s.sourceType,
        })),
      ...serverTopExtra,
    ]
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 6);

    const genreMap = new Map<Genre, { songCount: number; plays: number }>();
    for (const g of ALLOWED_GENRES) {
      genreMap.set(g, { songCount: 0, plays: 0 });
    }
    for (const s of songsWithRealMusePlays) {
      const current = genreMap.get(s.genre) || { songCount: 0, plays: 0 };
      current.songCount += 1;
      current.plays += s.realMusePlays;
      genreMap.set(s.genre, current);
    }
    // Add plays from any Express-only songs not yet in Firestore
    if (extraServerSongPlays > 0 && serverStats?.content?.genreBreakdown) {
      const seedGenreIds = new Map<string, Genre>();
      for (const s of INITIAL_SONGS) {
        if (!fsSongIdSet.has(s.id)) seedGenreIds.set(s.id, s.genre);
      }
      for (const [id, count] of Object.entries(serverSongMusePlaysById)) {
        if (!fsSongIdSet.has(id)) {
          const g = seedGenreIds.get(id);
          if (g) {
            const cur = genreMap.get(g) || { songCount: 0, plays: 0 };
            cur.plays += Number(count) || 0;
            genreMap.set(g, cur);
          }
        }
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      visits: {
        totalVisits,
        todayVisits: dailyMap.get(todayKey)?.visits || 0,
        last7Days,
      },
      registrations: {
        totalUsers: users.length,
        listenerCount: users.filter((u) => u.role === 'listener').length,
        artistCount: users.filter((u) => u.role === 'artist').length,
        adminCount: users.filter((u) => u.role === 'admin').length,
        todayRegistrations: users.filter((u) => u.createdAt.slice(0, 10) === todayKey).length,
        recentUsers: [...users]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 50),
      },
      content: {
        totalPlays,
        todayPlays: dailyMap.get(todayKey)?.plays || 0,
        totalLikes,
        totalSongs: Math.max(songs.length, serverStats?.content?.totalSongs || 0),
        pendingSongsCount: songs.filter((s) => s.approvalStatus === 'pending').length,
        communityUploadedSongs,
        originalGroupSongs,
        totalPlaylists: Math.max(playlists.length, serverStats?.content?.totalPlaylists || 0),
        totalArtists: Math.max(artists.length, serverStats?.content?.totalArtists || 0),
        totalAlbums: serverStats?.content?.totalAlbums ?? INITIAL_ALBUMS.length,
        totalPodcasts: Math.max(podcasts.length, serverStats?.content?.totalPodcasts ?? INITIAL_PODCASTS.length),
        podcastMusePlays: totalPodcastMusePlays,
        topSongs,
        genreBreakdown: Array.from(genreMap.entries())
          .map(([genre, val]) => ({
            genre,
            songCount: val.songCount,
            plays: val.plays,
          }))
          .sort((a, b) => b.plays - a.plays),
      },
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('{"error":')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.LIST, 'analyticsDaily');
  }
}

export async function updateMemberRole(
  targetUserId: string,
  nextRole: 'listener' | 'artist' | 'admin'
): Promise<{ id: string; role: User['role'] }> {
  const fbUser = auth.currentUser;
  const firebaseVerified = Boolean(fbUser && fbUser.emailVerified);
  const idToken = firebaseVerified ? await fbUser!.getIdToken().catch(() => '') : '';

  // Try Express server store first (handles username/password accounts)
  const serverRes = await serverFetch(`/api/admin/users/${encodeURIComponent(targetUserId)}/role`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { 'X-Firebase-Id-Token': idToken } : {}),
    },
    body: JSON.stringify({ role: nextRole }),
  }).catch(() => null);

  if (serverRes && serverRes.ok) {
    // Also mirror role into Firestore publicUsers if Firebase admin is signed in
    if (firebaseVerified) {
      const pubRef = doc(db, 'publicUsers', targetUserId);
      const pubSnap = await getDoc(pubRef).catch(() => null);
      if (pubSnap && pubSnap.exists()) {
        await updateDoc(pubRef, { role: nextRole }).catch(() => {});
      }
    }
    return { id: targetUserId, role: nextRole };
  }

  if (serverRes && serverRes.status !== 404) {
    const errJson = (await serverRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || 'Không thể cập nhật phân quyền cho thành viên này.');
  }

  // Fallback for Firebase Google users stored in Firestore
  if (!firebaseVerified || !fbUser) {
    throw new Error('Chỉ Quản trị viên mới có quyền phân quyền thành viên.');
  }

  if (targetUserId === fbUser.uid && nextRole !== 'admin') {
    throw new Error('Bạn không thể tự gỡ quyền quản trị của chính mình.');
  }

  const adminRef = doc(db, 'admins', targetUserId);
  try {
    const adminSnap = await getDoc(adminRef);
    if (nextRole === 'admin') {
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          userId: targetUserId,
          grantedBy: fbUser.uid,
          createdAt: serverTimestamp(),
        });
      }
    } else if (adminSnap.exists()) {
      const adminEmail = String((adminSnap.data() as { email?: string }).email || '').toLowerCase();
      if (adminEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
        throw new Error('Không thể hạ quyền Quản trị viên gốc của nền tảng.');
      }
      await deleteDoc(adminRef);
    }

    const userRef = doc(db, 'users', targetUserId);
    const userSnap = await getDoc(userRef).catch(() => null);
    if (userSnap && userSnap.exists()) {
      await updateDoc(userRef, { role: nextRole });
    }

    const pubRef = doc(db, 'publicUsers', targetUserId);
    const pubSnap = await getDoc(pubRef).catch(() => null);
    if (pubSnap && pubSnap.exists()) {
      await updateDoc(pubRef, { role: nextRole });
    }

    return { id: targetUserId, role: nextRole };
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{"error":')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUserId}`);
  }
}

export async function createPlaylist(payload: {
  title: string;
  moodOrGenre: string;
  description: string;
  coverUrl: string;
  songIds: string[];
  visibility?: ContentVisibility;
}): Promise<{ playlist: Playlist }> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để tạo playlist mới.');
    }
    const res = await serverFetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { playlist?: Playlist; error?: string };
    if (!res.ok || !data.playlist) {
      throw new Error(data.error || 'Không thể tạo playlist.');
    }
    return { playlist: data.playlist };
  }

  const fbUser = auth.currentUser;
  const currentUser = await syncFirebaseUserProfile(fbUser);

  const cleanTitle = payload.title.normalize('NFC').trim().slice(0, 120);
  const cleanDesc = payload.description.normalize('NFC').trim().slice(0, 600);
  if (!cleanTitle || !cleanDesc) {
    throw new Error('Vui lòng nhập tên và mô tả playlist.');
  }

  const cleanMood =
    payload.moodOrGenre.normalize('NFC').trim().slice(0, 100) || 'Playlist cá nhân';
  const cleanCover =
    payload.coverUrl && isValidMediaUrlString(payload.coverUrl.trim())
      ? payload.coverUrl.trim().slice(0, 600)
      : '/src/assets/images/playlist_dem_mua_1796132620238.jpg';
  const cleanSongIds = Array.isArray(payload.songIds)
    ? payload.songIds.filter((id) => typeof id === 'string' && id.length <= 128).slice(0, 100)
    : [];
  const safeVisibility: ContentVisibility = payload.visibility === 'private' ? 'private' : 'public';
  const isPersonal = currentUser.role !== 'admin';

  const playlistId = slugifyId('pl', cleanTitle);
  const docPayload = {
    id: playlistId,
    title: cleanTitle,
    moodOrGenre: cleanMood,
    description: cleanDesc,
    coverUrl: cleanCover,
    songIds: cleanSongIds,
    curatorName: currentUser.displayName.slice(0, 80),
    curatorUserId: fbUser.uid,
    visibility: safeVisibility,
    isPersonal,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'playlists', playlistId), docPayload);
    cleanSongIds.forEach((songId, position) => {
      const entryId = `${playlistId}__${songId}__${position}`;
      batch.set(doc(db, 'playlistSongs', entryId), {
        id: entryId,
        playlistId,
        songId,
        position,
        ownerUserId: fbUser.uid,
        visibility: safeVisibility,
        addedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `playlists/${playlistId}`);
  }

  return {
    playlist: {
      id: playlistId,
      title: cleanTitle,
      moodOrGenre: cleanMood,
      description: cleanDesc,
      coverUrl: cleanCover,
      songIds: cleanSongIds,
      curatorName: currentUser.displayName,
      curatorUserId: fbUser.uid,
      visibility: safeVisibility,
      isPersonal,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function updatePlaylistDetails(
  playlistId: string,
  updates: {
    title?: string;
    moodOrGenre?: string;
    description?: string;
    coverUrl?: string;
    songIds?: string[];
    visibility?: ContentVisibility;
  }
): Promise<Playlist> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để chỉnh sửa playlist.');
    }
    const res = await serverFetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = (await res.json().catch(() => ({}))) as { playlist?: Playlist; error?: string };
    if (!res.ok || !data.playlist) {
      throw new Error(data.error || 'Không thể cập nhật playlist.');
    }
    return data.playlist;
  }

  const fbUser = auth.currentUser;
  const plRef = doc(db, 'playlists', playlistId);
  try {
    const snap = await getDoc(plRef);
    if (!snap.exists()) throw new Error('Không tìm thấy playlist.');
    const existing = cleanPlaylistDoc(snap.id, snap.data() as Record<string, unknown>);
    const patch: Record<string, unknown> = {};
    if (typeof updates.title === 'string' && updates.title.trim()) {
      patch.title = updates.title.normalize('NFC').trim().slice(0, 120);
    }
    if (typeof updates.moodOrGenre === 'string' && updates.moodOrGenre.trim()) {
      patch.moodOrGenre = updates.moodOrGenre.normalize('NFC').trim().slice(0, 100);
    }
    if (typeof updates.description === 'string') {
      patch.description =
        updates.description.normalize('NFC').trim().slice(0, 600) || existing.description;
    }
    if (typeof updates.coverUrl === 'string' && isValidMediaUrlString(updates.coverUrl.trim())) {
      patch.coverUrl = updates.coverUrl.trim().slice(0, 600);
    }
    if (updates.visibility === 'public' || updates.visibility === 'private') {
      patch.visibility = updates.visibility;
    }
    if (Array.isArray(updates.songIds)) {
      patch.songIds = Array.from(new Set(updates.songIds.map(String))).slice(0, 100);
    }
    await updateDoc(plRef, patch);

    if (Array.isArray(updates.songIds) || updates.visibility) {
      const nextIds = (patch.songIds as string[]) || existing.songIds;
      const nextVis: ContentVisibility =
        (patch.visibility as ContentVisibility) || existing.visibility || 'public';
      const oldEntriesSnap = await getDocs(
        query(collection(db, 'playlistSongs'), where('playlistId', '==', playlistId))
      ).catch(() => null);
      const batch = writeBatch(db);
      oldEntriesSnap?.docs.forEach((d) => batch.delete(d.ref));
      nextIds.forEach((songId, position) => {
        const entryId = `${playlistId}__${songId}__${position}`;
        batch.set(doc(db, 'playlistSongs', entryId), {
          id: entryId,
          playlistId,
          songId,
          position,
          ownerUserId: existing.curatorUserId || fbUser.uid,
          visibility: nextVis,
          addedAt: serverTimestamp(),
        });
      });
      await batch.commit().catch(() => {});
    }

    const updatedSnap = await getDoc(plRef);
    return cleanPlaylistDoc(playlistId, updatedSnap.data() as Record<string, unknown>);
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{"error":')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `playlists/${playlistId}`);
  }
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) throw new Error('Vui lòng đăng nhập để xóa playlist.');
    const res = await serverFetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Không thể xóa playlist.');
    return;
  }

  try {
    await deleteDoc(doc(db, 'playlists', playlistId));
    const entries = await getDocs(
      query(collection(db, 'playlistSongs'), where('playlistId', '==', playlistId))
    ).catch(() => null);
    entries?.docs.forEach((d) => void deleteDoc(d.ref).catch(() => {}));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `playlists/${playlistId}`);
  }
}

export async function createAlbum(payload: {
  title: string;
  artistName: string;
  coverUrl: string;
  releaseYear: number;
  genre: string;
  description: string;
  songIds: string[];
}): Promise<Album> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch('/api/albums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { album?: Album; error?: string };
    if (!res.ok || !data.album) throw new Error(data.error || 'Không thể tạo album.');
    return data.album;
  }

  const fbUser = auth.currentUser;
  const cleanTitle = payload.title.normalize('NFC').trim().slice(0, 140);
  const cleanArtist = payload.artistName.normalize('NFC').trim().slice(0, 100);
  const cleanCover = isValidMediaUrlString(payload.coverUrl.trim())
    ? payload.coverUrl.trim().slice(0, 600)
    : '/src/assets/images/album_vinyl_cover_1796738649168.jpg';

  const artistsSnap = await getDocs(collection(db, 'artists'));
  const matchedArtist = artistsSnap.docs
    .map((d) => cleanArtistDoc(d.id, d.data() as Record<string, unknown>))
    .find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());
  const artistId = matchedArtist?.id || slugifyId('artist', cleanArtist);

  if (!matchedArtist) {
    await setDoc(doc(db, 'artists', artistId), {
      id: artistId,
      name: cleanArtist,
      roleLabel: 'Nghệ sĩ độc lập · Việt Nam',
      city: 'Việt Nam',
      bio: `${cleanArtist} — nghệ sĩ góp mặt trên MUSE.`,
      avatarUrl: cleanCover,
      followers: 1,
      verifiedIndie: true,
      ownerUserId: fbUser.uid,
      createdAt: serverTimestamp(),
    });
  }

  const albumId = slugifyId('album', cleanTitle);
  const releaseYear =
    Number(payload.releaseYear) >= 1990 && Number(payload.releaseYear) <= 2035
      ? Math.round(Number(payload.releaseYear))
      : new Date().getFullYear();

  try {
    await setDoc(doc(db, 'albums', albumId), {
      id: albumId,
      title: cleanTitle,
      artistId,
      artistName: cleanArtist,
      coverUrl: cleanCover,
      releaseYear,
      genre: payload.genre.normalize('NFC').trim().slice(0, 80) || 'Indie Pop',
      description: payload.description.normalize('NFC').trim().slice(0, 800) || 'Album trên MUSE.',
      songIds: payload.songIds.slice(0, 60),
      ownerUserId: fbUser.uid,
      createdAt: serverTimestamp(),
    });
    return {
      id: albumId,
      title: cleanTitle,
      artistId,
      artistName: cleanArtist,
      coverUrl: cleanCover,
      releaseYear,
      genre: payload.genre || 'Indie Pop',
      description: payload.description,
      songIds: payload.songIds,
      ownerUserId: fbUser.uid,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `albums/${albumId}`);
  }
}

export async function updateAlbum(
  albumId: string,
  updates: Partial<Omit<Album, 'id' | 'createdAt'>>
): Promise<Album> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch(`/api/albums/${encodeURIComponent(albumId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = (await res.json().catch(() => ({}))) as { album?: Album; error?: string };
    if (!res.ok || !data.album) throw new Error(data.error || 'Không thể cập nhật album.');
    return data.album;
  }

  const ref = doc(db, 'albums', albumId);
  try {
    const patch: Record<string, unknown> = {};
    if (updates.title) patch.title = updates.title.normalize('NFC').trim().slice(0, 140);
    if (updates.artistName) patch.artistName = updates.artistName.normalize('NFC').trim().slice(0, 100);
    if (updates.coverUrl && isValidMediaUrlString(updates.coverUrl)) patch.coverUrl = updates.coverUrl;
    if (updates.releaseYear) patch.releaseYear = Math.round(updates.releaseYear);
    if (updates.genre) patch.genre = updates.genre.slice(0, 80);
    if (updates.description) patch.description = updates.description.slice(0, 800);
    if (Array.isArray(updates.songIds)) patch.songIds = updates.songIds.slice(0, 60);
    await updateDoc(ref, patch);
    const snap = await getDoc(ref);
    return cleanAlbumDoc(albumId, snap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `albums/${albumId}`);
  }
}

export async function deleteAlbum(albumId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch(`/api/albums/${encodeURIComponent(albumId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Không thể xóa album.');
    return;
  }
  try {
    await deleteDoc(doc(db, 'albums', albumId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `albums/${albumId}`);
  }
}

export async function createPodcast(payload: {
  title: string;
  hostName: string;
  category: PodcastCategory;
  topic: string;
  description: string;
  coverUrl: string;
  sourceUrl?: string;
  embedUrl?: string;
  durationSec?: number;
  visibility?: ContentVisibility;
}): Promise<Podcast> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch('/api/podcasts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { podcast?: Podcast; error?: string };
    if (!res.ok || !data.podcast) throw new Error(data.error || 'Không thể tạo podcast / sách nói.');
    return data.podcast;
  }

  const fbUser = auth.currentUser;
  const user = await syncFirebaseUserProfile(fbUser);
  const podId = slugifyId('pod', payload.title);
  const cleanCover = isValidMediaUrlString(payload.coverUrl.trim())
    ? payload.coverUrl.trim().slice(0, 600)
    : '/src/assets/images/podcast_studio_mic_1796738628202.jpg';

  const parsed = payload.sourceUrl
    ? parseMusicSourceUrl(payload.sourceUrl.trim(), payload.embedUrl)
    : { sourceType: 'none' as const, embedUrl: '' };
  const validSource =
    parsed.sourceType === 'mp3' || parsed.sourceType === 'youtube' || parsed.sourceType === 'soundcloud';

  const docData: Record<string, unknown> = {
    id: podId,
    title: payload.title.normalize('NFC').trim().slice(0, 160),
    hostName: payload.hostName.normalize('NFC').trim().slice(0, 100),
    category: payload.category === 'Sách nói' ? 'Sách nói' : 'Podcast',
    topic: payload.topic.normalize('NFC').trim().slice(0, 100) || 'Âm nhạc độc lập',
    description: payload.description.normalize('NFC').trim().slice(0, 1000) || 'Tập phát trên MUSE.',
    coverUrl: cleanCover,
    sourceType: validSource ? parsed.sourceType : 'none',
    ...(validSource
      ? {
          sourceUrl: payload.sourceUrl!.trim().slice(0, 600),
          embedUrl: parsed.embedUrl.slice(0, 700),
        }
      : {}),
    durationSec:
      payload.durationSec && payload.durationSec >= 10 && payload.durationSec <= 14400
        ? Math.round(payload.durationSec)
        : 1200,
    plays: 0,
    musePlays: 0,
    visibility: payload.visibility === 'private' ? 'private' : 'public',
    approvalStatus: user.role === 'admin' ? 'approved' : 'pending',
    uploadedByUserId: fbUser.uid,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'podcasts', podId), docData);
    return {
      id: podId,
      title: String(docData.title),
      hostName: String(docData.hostName),
      category: docData.category as PodcastCategory,
      topic: String(docData.topic),
      description: String(docData.description),
      coverUrl: cleanCover,
      sourceUrl: validSource ? String(docData.sourceUrl) : '',
      embedUrl: validSource ? String(docData.embedUrl) : '',
      sourceType: docData.sourceType as Podcast['sourceType'],
      durationSec: Number(docData.durationSec),
      plays: 0,
      musePlays: 0,
      visibility: docData.visibility as ContentVisibility,
      approvalStatus: docData.approvalStatus as ApprovalStatus,
      uploadedByUserId: fbUser.uid,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `podcasts/${podId}`);
  }
}

export async function updatePodcast(
  podcastId: string,
  updates: {
    title?: string;
    hostName?: string;
    category?: PodcastCategory;
    topic?: string;
    description?: string;
    coverUrl?: string;
    sourceUrl?: string;
    embedUrl?: string;
    durationSec?: number;
    visibility?: ContentVisibility;
    approvalStatus?: ApprovalStatus;
  }
): Promise<Podcast> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch(`/api/podcasts/${encodeURIComponent(podcastId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = (await res.json().catch(() => ({}))) as { podcast?: Podcast; error?: string };
    if (!res.ok || !data.podcast) throw new Error(data.error || 'Không thể cập nhật podcast.');
    return data.podcast;
  }

  const ref = doc(db, 'podcasts', podcastId);
  try {
    const patch: Record<string, unknown> = {};
    if (updates.title) patch.title = updates.title.normalize('NFC').trim().slice(0, 160);
    if (updates.hostName) patch.hostName = updates.hostName.normalize('NFC').trim().slice(0, 100);
    if (updates.category) patch.category = updates.category;
    if (updates.topic) patch.topic = updates.topic.normalize('NFC').trim().slice(0, 100);
    if (updates.description) patch.description = updates.description.normalize('NFC').trim().slice(0, 1000);
    if (updates.coverUrl && isValidMediaUrlString(updates.coverUrl)) patch.coverUrl = updates.coverUrl;
    if (updates.sourceUrl !== undefined) {
      if (updates.sourceUrl.trim()) {
        const parsed = parseMusicSourceUrl(updates.sourceUrl.trim(), updates.embedUrl);
        if (parsed.sourceType === 'mp3' || parsed.sourceType === 'youtube' || parsed.sourceType === 'soundcloud') {
          patch.sourceType = parsed.sourceType;
          patch.sourceUrl = updates.sourceUrl.trim().slice(0, 600);
          patch.embedUrl = parsed.embedUrl.slice(0, 700);
        } else {
          throw new Error('Nguồn âm thanh phải là tệp MP3 hoặc link YouTube/SoundCloud hợp lệ.');
        }
      } else {
        patch.sourceType = 'none';
        patch.sourceUrl = '';
        patch.embedUrl = '';
      }
    }
    if (updates.durationSec && updates.durationSec >= 10) {
      patch.durationSec = Math.round(updates.durationSec);
    }
    if (updates.visibility) patch.visibility = updates.visibility;
    if (updates.approvalStatus) patch.approvalStatus = updates.approvalStatus;

    await updateDoc(ref, patch);
    const snap = await getDoc(ref);
    return cleanPodcastDoc(podcastId, snap.data() as Record<string, unknown>);
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{"error":')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `podcasts/${podcastId}`);
  }
}

export async function deletePodcast(podcastId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    const res = await serverFetch(`/api/podcasts/${encodeURIComponent(podcastId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error || 'Không thể xóa podcast.');
    return;
  }
  try {
    await deleteDoc(doc(db, 'podcasts', podcastId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `podcasts/${podcastId}`);
  }
}

export async function createReview(payload: {
  targetType: 'song' | 'platform';
  targetId?: string;
  rating: number;
  comment: string;
}): Promise<{ review: ReviewItem }> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để gửi đánh giá và bình luận.');
    }
    const res = await serverFetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { review?: ReviewItem; error?: string };
    if (!res.ok || !data.review) {
      throw new Error(data.error || 'Không thể gửi đánh giá.');
    }
    return { review: data.review };
  }

  const fbUser = auth.currentUser;
  const currentUser = await syncFirebaseUserProfile(fbUser);

  const rating = Math.round(Number(payload.rating));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Vui lòng chọn số sao đánh giá từ 1 đến 5.');
  }

  const cleanComment = payload.comment.normalize('NFC').trim().slice(0, 1000);
  if (!cleanComment) {
    throw new Error('Nội dung bình luận không được để trống.');
  }

  const targetType = payload.targetType === 'song' ? 'song' : 'platform';
  const resolvedTargetId =
    targetType === 'song' && payload.targetId ? payload.targetId.trim() : 'muse-platform';

  if (targetType === 'song') {
    try {
      const songSnap = await getDoc(doc(db, 'songs', resolvedTargetId));
      if (!songSnap.exists()) {
        throw new Error('Bài hát này đang chờ quản trị viên đồng bộ lần đầu lên đám mây hoặc đã bị xóa.');
      }
    } catch (err) {
      if (err instanceof Error && !err.message.startsWith('{"error":')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.GET, `songs/${resolvedTargetId}`);
    }
  }

  const reviewId = slugifyId('rev', currentUser.username);
  const reviewDoc = {
    id: reviewId,
    targetType,
    targetId: resolvedTargetId,
    userId: fbUser.uid,
    authorName: currentUser.displayName.slice(0, 80),
    authorRole: currentUser.role,
    rating,
    comment: cleanComment,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'reviews', reviewId), reviewDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${reviewId}`);
  }

  return {
    review: {
      id: reviewId,
      targetType,
      targetId: resolvedTargetId,
      userId: fbUser.uid,
      authorName: currentUser.displayName,
      authorRole: currentUser.role,
      rating,
      comment: cleanComment,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function deleteReview(reviewId: string): Promise<void> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để xóa bình luận.');
    }
    const res = await serverFetch(`/api/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Không thể xóa bình luận.');
    }
    return;
  }

  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
  }
}

export async function askAiMoodRecommendation(payload: {
  moodPrompt: string;
  preferredGenre?: string;
  songs?: Song[];
}): Promise<AiRecommendationResult> {
  const catalogSummary = payload.songs?.slice(0, 45).map((s) => ({
    id: s.id,
    title: s.title,
    artistName: s.artistName,
    genre: s.genre,
    mood: s.mood,
    bpm: s.bpm,
    description: s.description,
  }));

  const res = await serverFetch('/api/ai/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      moodPrompt: payload.moodPrompt,
      preferredGenre: payload.preferredGenre,
      catalogSummary,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Không thể kết nối AI gợi ý lúc này.');
  }
  return data as AiRecommendationResult;
}

function compressCoverImage(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowedTypes.has(file.type)) {
      reject(new Error('Vui lòng chọn ảnh định dạng JPG, PNG hoặc WebP.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 720;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Không thể xử lý tệp ảnh này.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const outputMime = 'image/jpeg';
      let quality = 0.82;
      let dataUrl = canvas.toDataURL(outputMime, quality);
      while (dataUrl.length > 650000 && quality > 0.35) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL(outputMime, quality);
      }
      if (dataUrl.length > 690000) {
        reject(new Error('Ảnh quá lớn sau khi nén. Vui lòng chọn ảnh nhẹ hơn.'));
        return;
      }
      resolve({ dataUrl, mimeType: outputMime });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể xử lý tệp ảnh này.'));
    };
    img.src = objectUrl;
  });
}

export async function uploadCoverImage(file: File): Promise<{ url: string }> {
  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để tải ảnh bìa lên.');
    }
    const { dataUrl } = await compressCoverImage(file);
    const res = await serverFetch('/api/uploads/cover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Không thể tải ảnh bìa lên.');
    }
    return { url: data.url };
  }

  const fbUser = auth.currentUser;
  const { dataUrl, mimeType } = await compressCoverImage(file);
  const mediaId = slugifyId('cover', 'img');

  try {
    await setDoc(doc(db, 'mediaFiles', mediaId), {
      id: mediaId,
      mediaType: 'cover',
      mimeType,
      totalChunks: 0,
      dataUrl,
      ownerId: fbUser.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `mediaFiles/${mediaId}`);
  }

  const museUrl = `muse-media://${mediaId}`;
  setResolvedMediaCache(museUrl, dataUrl);
  return { url: museUrl };
}

function readAudioDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const d =
        Number.isFinite(audio.duration) && audio.duration >= 10
          ? Math.round(audio.duration)
          : undefined;
      URL.revokeObjectURL(objectUrl);
      resolve(d);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(undefined);
    };
    audio.src = objectUrl;
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const commaIdx = reader.result.indexOf(',');
        resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
      } else {
        reject(new Error('Không thể đọc tệp MP3.'));
      }
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp MP3.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadAudioMp3(file: File): Promise<{ url: string; durationSec?: number }> {
  const isMp3Mime = file.type === 'audio/mpeg' || file.type === 'audio/mp3' || file.type === '';
  const isMp3Ext = file.name.toLowerCase().endsWith('.mp3');
  if (!isMp3Ext && !isMp3Mime) {
    throw new Error('Vui lòng chọn tệp âm thanh định dạng MP3.');
  }

  if (!isFirebaseVerifiedUser() || !auth.currentUser) {
    if (!activeServerUser) {
      throw new Error('Vui lòng đăng nhập để tải tệp MP3 lên.');
    }
    if (file.size === 0 || file.size > 15 * 1024 * 1024) {
      throw new Error('Dung lượng tệp MP3 tối đa là 15 MB.');
    }
    const [durationSec, buf] = await Promise.all([readAudioDuration(file), file.arrayBuffer()]);
    const res = await serverFetch('/api/uploads/audio', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/mpeg' },
      body: buf,
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Không thể tải tệp MP3 lên.');
    }
    return { url: data.url, durationSec };
  }

  const fbUser = auth.currentUser;
  if (file.size === 0 || file.size > 10 * 1024 * 1024) {
    throw new Error('Dung lượng tệp MP3 tối đa là 10 MB để đồng bộ trực tiếp trên đám mây.');
  }

  const [durationSec, base64] = await Promise.all([
    readAudioDuration(file),
    readFileAsBase64(file),
  ]);

  const chunkSize = 640000;
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += chunkSize) {
    chunks.push(base64.slice(i, i + chunkSize));
  }
  if (chunks.length > 30) {
    throw new Error('Tệp MP3 vượt quá giới hạn lưu trữ đám mây.');
  }

  const mediaId = slugifyId('audio', 'mp3');
  try {
    await setDoc(doc(db, 'mediaFiles', mediaId), {
      id: mediaId,
      mediaType: 'audio',
      mimeType: 'audio/mpeg',
      totalChunks: chunks.length,
      ownerId: fbUser.uid,
      createdAt: serverTimestamp(),
    });

    for (let i = 0; i < chunks.length; i += 1) {
      await setDoc(doc(db, 'mediaFiles', mediaId, 'chunks', `chunk-${i}`), {
        index: i,
        data: chunks[i],
        ownerId: fbUser.uid,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `mediaFiles/${mediaId}`);
  }

  const museUrl = `muse-media://${mediaId}`;
  const localBlobUrl = URL.createObjectURL(file);
  setResolvedMediaCache(museUrl, localBlobUrl);
  return { url: museUrl, durationSec };
}
