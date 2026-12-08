import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  buildPlaylistSongsIndex,
  hashPassword,
  isSafeMediaUrl,
  loadDb,
  sanitizeUser,
  saveDb,
  verifyPassword,
  type StoredUser,
} from './server/store';
import { hasPlayableSource, parseMusicSourceUrl } from './src/utils/embedParser';
import type {
  Album,
  ApprovalStatus,
  Artist,
  ContentVisibility,
  Genre,
  ListenHistoryEntry,
  Mood,
  Playlist,
  Podcast,
  PodcastCategory,
  ReviewItem,
  Song,
} from './src/types';

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE = 'muse_session';
const BOOTSTRAPPED_ADMIN_EMAIL = 'huathivien2005@gmail.com';

interface FirebaseAppletCfg {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedFirebaseCfg: FirebaseAppletCfg | null = null;
function getFirebaseConfig(): FirebaseAppletCfg {
  if (cachedFirebaseCfg !== null) return cachedFirebaseCfg;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      cachedFirebaseCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseAppletCfg;
      return cachedFirebaseCfg;
    }
  } catch {
    // Ignore missing config
  }
  cachedFirebaseCfg = {};
  return cachedFirebaseCfg;
}

async function verifyFirebaseUserFromHeader(req: express.Request): Promise<{
  uid: string;
  email: string;
  isAdmin: boolean;
} | null> {
  const tokenHeader = req.headers['x-firebase-id-token'];
  const idToken = typeof tokenHeader === 'string' ? tokenHeader.trim() : '';
  const { apiKey, projectId, firestoreDatabaseId } = getFirebaseConfig();
  if (!idToken || !apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const fbUser = data.users?.[0];
    if (!fbUser?.emailVerified || !fbUser.localId) return null;

    const cleanEmail = typeof fbUser.email === 'string' ? fbUser.email.trim().toLowerCase() : '';
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
      return { isAdmin: true, uid: fbUser.localId, email: cleanEmail };
    }

    if (projectId && firestoreDatabaseId && /^[a-zA-Z0-9_-]+$/.test(fbUser.localId)) {
      const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/admins/${encodeURIComponent(
        fbUser.localId
      )}`;
      const adminResp = await fetch(adminDocUrl, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (adminResp.ok) {
        return { isAdmin: true, uid: fbUser.localId, email: cleanEmail };
      }
    }

    return { isAdmin: false, uid: fbUser.localId, email: cleanEmail };
  } catch {
    return null;
  }
}

async function verifyFirebaseAdminFromHeader(req: express.Request): Promise<{
  isAdmin: boolean;
  uid?: string;
  email?: string;
}> {
  const fb = await verifyFirebaseUserFromHeader(req);
  if (!fb || !fb.isAdmin) return { isAdmin: false };
  return { isAdmin: true, uid: fb.uid, email: fb.email };
}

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

interface SessionPayload {
  userId: string;
  role: 'listener' | 'artist' | 'admin';
  exp: number;
}

function signSession(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token: string): SessionPayload | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) result[k] = decodeURIComponent(v);
  }
  return result;
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAge = 60 * 60 * 24 * 7;
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAuthenticatedUser(req: express.Request): StoredUser | null {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  let viaCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE]) {
      token = cookies[SESSION_COOKIE];
      viaCookie = true;
    }
  }

  if (!token) return null;

  // Enforce CSRF protection on state-changing requests authenticated via cookies
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const customHeader = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const originMatches =
      typeof origin === 'string' && typeof host === 'string' && origin.includes(host);
    if (customHeader !== 'XMLHttpRequest' && !originMatches) {
      return null;
    }
  }

  const payload = verifySession(token);
  if (!payload) return null;

  const db = loadDb();
  return db.users.find((u) => u.id === payload.userId) || null;
}

function slugifyId(prefix: string, name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${prefix}-${clean || 'item'}-${crypto.randomBytes(3).toString('hex')}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Ensure DB and upload directories exist on startup
  loadDb();
  const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'covers');
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const AUDIO_UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads', 'audio');
  if (!fs.existsSync(AUDIO_UPLOADS_DIR)) {
    fs.mkdirSync(AUDIO_UPLOADS_DIR, { recursive: true });
  }

  // Upload cover image from user's local library (authenticated users)
  // Registered before global 1mb JSON parser so payloads up to 6mb (4MB binary) succeed.
  app.post('/api/uploads/cover', express.json({ limit: '6mb' }), async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbUser = currentUser ? null : await verifyFirebaseUserFromHeader(req);
    if (!currentUser && !fbUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để tải ảnh bìa lên.' });
      return;
    }

    const { dataUrl } = req.body || {};
    if (typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Dữ liệu ảnh không hợp lệ.' });
      return;
    }

    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.' });
      return;
    }

    const declaredFormat = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Kích thước ảnh tối đa là 4 MB.' });
      return;
    }

    // Verify image magic bytes
    const isJpeg =
      declaredFormat === 'jpeg' &&
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
    const isPng =
      declaredFormat === 'png' &&
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isWebp =
      declaredFormat === 'webp' &&
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    if (!isJpeg && !isPng && !isWebp) {
      res.status(400).json({ error: 'Tệp ảnh không đúng định dạng hợp lệ.' });
      return;
    }

    const ext = declaredFormat === 'jpeg' ? 'jpg' : declaredFormat;
    const safeFilename = `cover-${crypto.randomBytes(8).toString('hex')}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeFilename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Đường dẫn tệp không hợp lệ.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ url: `/api/uploads/covers/${safeFilename}` });
  });

  // Serve uploaded cover images securely
  app.get('/api/uploads/covers/:filename', (req, res) => {
    const filename = req.params.filename || '';
    const match = /^cover-[a-f0-9]{16}\.(jpg|png|webp)$/.exec(filename);
    if (!match) {
      res.status(404).end();
      return;
    }

    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).end();
      return;
    }

    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };
    res.setHeader('Content-Type', mimeMap[match[1]] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  // Upload MP3 audio file from user's personal library (authenticated users)
  app.post(
    '/api/uploads/audio',
    express.raw({
      type: ['audio/mpeg', 'audio/mp3', 'application/octet-stream'],
      limit: '16mb',
    }),
    async (req, res) => {
      const currentUser = getAuthenticatedUser(req);
      const fbUser = currentUser ? null : await verifyFirebaseUserFromHeader(req);
      if (!currentUser && !fbUser) {
        res.status(401).json({ error: 'Vui lòng đăng nhập để tải tệp MP3 lên.' });
        return;
      }

      const buffer = req.body;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Tệp MP3 không hợp lệ hoặc vượt quá 15 MB.' });
        return;
      }

      // Verify MP3 magic bytes: ID3v2 tag ('ID3') or MPEG audio frame sync (0xFF + 0xE0 mask)
      const isId3 =
        buffer.length >= 3 &&
        buffer[0] === 0x49 &&
        buffer[1] === 0x44 &&
        buffer[2] === 0x33;
      const isMpegFrame =
        buffer.length >= 2 &&
        buffer[0] === 0xff &&
        (buffer[1] & 0xe0) === 0xe0;

      if (!isId3 && !isMpegFrame) {
        res.status(400).json({ error: 'Tệp tải lên không đúng định dạng MP3 hợp lệ.' });
        return;
      }

      const safeFilename = `track-${crypto.randomBytes(8).toString('hex')}.mp3`;
      const targetPath = path.resolve(AUDIO_UPLOADS_DIR, safeFilename);
      if (!targetPath.startsWith(AUDIO_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Đường dẫn tệp không hợp lệ.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.status(201).json({ url: `/api/uploads/audio/${safeFilename}` });
    }
  );

  // Serve uploaded MP3 audio files securely
  app.get('/api/uploads/audio/:filename', (req, res) => {
    const filename = req.params.filename || '';
    if (!/^track-[a-f0-9]{16}\.mp3$/.test(filename)) {
      res.status(404).end();
      return;
    }

    const targetPath = path.resolve(AUDIO_UPLOADS_DIR, filename);
    if (!targetPath.startsWith(AUDIO_UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).end();
      return;
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(targetPath);
  });

  app.use(express.json({ limit: '1mb' }));

  // Fetch access-scoped catalog + current session user + non-PII community members
  app.get('/api/catalog', async (req, res) => {
    const db = loadDb();
    const currentUser = getAuthenticatedUser(req);
    const fbCaller = await verifyFirebaseUserFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || Boolean(fbCaller?.isAdmin);
    const callerUid = currentUser?.id || fbCaller?.uid || null;

    const visibleSongs = db.songs.filter((s) => {
      if (isAdmin) return true;
      const isPublicApproved =
        (!s.visibility || s.visibility === 'public') &&
        (!s.approvalStatus || s.approvalStatus === 'approved');
      if (isPublicApproved) return true;
      return Boolean(callerUid && s.uploadedByUserId === callerUid);
    });

    const visiblePlaylists = db.playlists.filter((p) => {
      if (isAdmin) return true;
      if (!p.visibility || p.visibility === 'public') return true;
      return Boolean(callerUid && p.curatorUserId === callerUid);
    });

    const visiblePlaylistIds = new Set(visiblePlaylists.map((p) => p.id));
    const visiblePlaylistSongs = db.playlistSongs.filter((ps) =>
      visiblePlaylistIds.has(ps.playlistId)
    );

    const visiblePodcasts = db.podcasts.filter((pod) => {
      if (isAdmin) return true;
      const isPublicApproved =
        (!pod.visibility || pod.visibility === 'public') &&
        (!pod.approvalStatus || pod.approvalStatus === 'approved');
      if (isPublicApproved) return true;
      return Boolean(callerUid && pod.uploadedByUserId === callerUid);
    });

    const userFavorites = callerUid
      ? db.favorites.filter((f) => f.userId === callerUid)
      : [];

    const userListenHistory = callerUid
      ? db.listenHistory
          .filter((h) => h.userId === callerUid)
          .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
          .slice(0, 60)
      : [];

    const communityMembers = [...db.users]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        createdAt: u.createdAt,
      }));

    res.json({
      songs: visibleSongs,
      albums: db.albums,
      playlists: visiblePlaylists,
      playlistSongs: visiblePlaylistSongs,
      favorites: userFavorites,
      podcasts: visiblePodcasts,
      listenHistory: userListenHistory,
      artists: db.artists,
      reviews: db.reviews,
      communityMembers,
      adminClaimed: Boolean(db.adminPasscodeHash),
      hasEnvAdminPasscode: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      user: currentUser ? sanitizeUser(currentUser) : null,
    });
  });

  // Restore current session user
  app.get('/api/auth/me', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    res.json({ user: currentUser ? sanitizeUser(currentUser) : null });
  });

  // Register listener or independent artist account with username, displayName, and password
  app.post('/api/auth/register', (req, res) => {
    const { username, email, password, displayName, role, artistBio } = req.body || {};
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      typeof displayName !== 'string'
    ) {
      res.status(400).json({ error: 'Vui lòng điền đầy đủ tên tài khoản, tên hiển thị và mật khẩu.' });
      return;
    }

    const cleanUsername = username.normalize('NFC').trim().toLowerCase();
    const cleanEmail = typeof email === 'string' ? email.normalize('NFC').trim().toLowerCase() : '';
    const cleanDisplay = displayName.normalize('NFC').trim();
    const cleanPassword = password.normalize('NFC');

    if (cleanUsername.length < 3 || cleanUsername.length > 40) {
      res.status(400).json({ error: 'Tên tài khoản cần từ 3 đến 40 ký tự.' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Email không đúng định dạng.' });
      return;
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 100) {
      res.status(400).json({ error: 'Mật khẩu cần ít nhất 6 ký tự.' });
      return;
    }
    if (!cleanDisplay || cleanDisplay.length > 60) {
      res.status(400).json({ error: 'Tên hiển thị không hợp lệ.' });
      return;
    }

    const db = loadDb();
    if (
      db.users.some(
        (u) =>
          u.username.normalize('NFC').toLowerCase() === cleanUsername ||
          (cleanEmail && u.email && u.email.normalize('NFC').toLowerCase() === cleanEmail)
      )
    ) {
      res.status(409).json({ error: 'Tên tài khoản hoặc email đã được sử dụng.' });
      return;
    }

    const safeRole: 'listener' | 'artist' = role === 'artist' ? 'artist' : 'listener';
    const { hash, salt } = hashPassword(cleanPassword);
    const newUser: StoredUser = {
      id: slugifyId('user', cleanUsername),
      username: cleanUsername,
      email: cleanEmail,
      displayName: cleanDisplay,
      role: safeRole,
      artistBio: typeof artistBio === 'string' ? artistBio.normalize('NFC').trim().slice(0, 400) : undefined,
      favoriteSongIds: [],
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);

    // If registering as an independent artist, create their artist profile if not present
    if (
      safeRole === 'artist' &&
      !db.artists.some((a) => a.name.toLowerCase() === cleanDisplay.toLowerCase())
    ) {
      db.artists.unshift({
        id: slugifyId('artist', cleanDisplay),
        name: cleanDisplay,
        roleLabel: 'Nghệ sĩ độc lập · Thành viên MUSE',
        city: 'Việt Nam',
        bio:
          newUser.artistBio ||
          `${cleanDisplay} là nghệ sĩ độc lập hoạt động trên nền tảng MUSE.`,
        avatarUrl: 'svg-preset:rose',
        followers: 1,
        verifiedIndie: false,
      });
    }

    saveDb(db);

    const token = signSession({
      userId: newUser.id,
      role: newUser.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  });

  // Login with username (or email), displayName, and password
  app.post('/api/auth/login', (req, res) => {
    const { username, displayName, identifier, password } = req.body || {};
    const rawAccount = typeof username === 'string' ? username : identifier;
    if (typeof rawAccount !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập tên tài khoản và mật khẩu.' });
      return;
    }

    const lookup = rawAccount.normalize('NFC').trim().toLowerCase();
    const lookupDisplay =
      typeof displayName === 'string' ? displayName.normalize('NFC').trim().toLowerCase() : '';

    if (!lookup || !password) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên tài khoản và mật khẩu.' });
      return;
    }

    const db = loadDb();
    const candidates = db.users.filter(
      (u) =>
        u.username.normalize('NFC').trim().toLowerCase() === lookup ||
        (u.email && u.email.normalize('NFC').trim().toLowerCase() === lookup) ||
        u.displayName.normalize('NFC').trim().toLowerCase() === lookup
    );

    const passwordMatchesUser = (u: StoredUser): boolean => {
      if (
        verifyPassword(password, u.passwordHash, u.passwordSalt) ||
        verifyPassword(password.normalize('NFC'), u.passwordHash, u.passwordSalt)
      ) {
        return true;
      }
      if (u.role === 'admin') {
        const envPasscode = process.env.ADMIN_PASSCODE?.trim();
        if (envPasscode) {
          const a = Buffer.from(password);
          const b = Buffer.from(envPasscode);
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
        }
        if (
          db.adminPasscodeHash &&
          db.adminPasscodeSalt &&
          (verifyPassword(password, db.adminPasscodeHash, db.adminPasscodeSalt) ||
            verifyPassword(password.normalize('NFC'), db.adminPasscodeHash, db.adminPasscodeSalt))
        ) {
          return true;
        }
      }
      return false;
    };

    const passwordMatchedUsers = candidates.filter(passwordMatchesUser);
    if (passwordMatchedUsers.length === 0) {
      res.status(401).json({ error: 'Tên tài khoản hoặc mật khẩu chưa chính xác.' });
      return;
    }

    const user = lookupDisplay
      ? passwordMatchedUsers.find(
          (u) => u.displayName.normalize('NFC').trim().toLowerCase() === lookupDisplay
        )
      : passwordMatchedUsers[0];

    if (!user) {
      res.status(401).json({
        error: 'Tên hiển thị chưa khớp với tên tài khoản đã đăng ký.',
      });
      return;
    }

    const token = signSession({
      userId: user.id,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(req, res, token);
    res.json({ user: sanitizeUser(user), token });
  });

  // Update authenticated user's profile (username, displayName, role, artistBio)
  app.patch('/api/auth/profile', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để cập nhật hồ sơ.' });
      return;
    }

    const { username, displayName, role, artistBio } = req.body || {};
    const db = loadDb();
    const target = db.users.find((u) => u.id === currentUser.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    if (typeof username === 'string' && username.trim()) {
      const cleanUsername = username.normalize('NFC').trim().toLowerCase();
      if (cleanUsername.length < 3 || cleanUsername.length > 40) {
        res.status(400).json({ error: 'Tên tài khoản cần từ 3 đến 40 ký tự.' });
        return;
      }
      if (
        db.users.some(
          (u) => u.id !== target.id && u.username.normalize('NFC').toLowerCase() === cleanUsername
        )
      ) {
        res.status(409).json({ error: 'Tên tài khoản này đã được sử dụng.' });
        return;
      }
      target.username = cleanUsername;
    }

    if (typeof displayName === 'string' && displayName.trim()) {
      const cleanDisplay = displayName.normalize('NFC').trim().slice(0, 60);
      target.displayName = cleanDisplay;
    }

    if (target.role !== 'admin' && (role === 'listener' || role === 'artist')) {
      target.role = role;
    }

    if (typeof artistBio === 'string') {
      target.artistBio = artistBio.normalize('NFC').trim().slice(0, 400);
    }

    saveDb(db);
    res.json({ user: sanitizeUser(target) });
  });

  // First-run admin claim when ADMIN_PASSCODE env var is not configured
  app.post('/api/auth/claim-admin', (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(403).json({
        error: 'Hệ thống đã cấu hình mã quản trị viên từ biến môi trường.',
      });
      return;
    }

    const db = loadDb();
    if (db.adminPasscodeHash) {
      res.status(409).json({
        error: 'Tài khoản quản trị viên đã được kích hoạt trước đó. Vui lòng đăng nhập.',
      });
      return;
    }

    const { email, displayName, passcode } = req.body || {};
    if (
      typeof email !== 'string' ||
      typeof displayName !== 'string' ||
      typeof passcode !== 'string' ||
      passcode.length < 6
    ) {
      res.status(400).json({
        error: 'Vui lòng nhập email, tên hiển thị và mật khẩu quản trị từ 6 ký tự trở lên.',
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanDisplay = displayName.trim().slice(0, 60);
    const { hash, salt } = hashPassword(passcode);

    db.adminPasscodeHash = hash;
    db.adminPasscodeSalt = salt;
    db.adminEmail = cleanEmail;

    let adminUser = db.users.find((u) => u.role === 'admin' || u.email === cleanEmail);
    if (!adminUser) {
      adminUser = {
        id: 'user-admin-muse',
        username: 'admin',
        email: cleanEmail,
        displayName: cleanDisplay || 'Quản trị viên MUSE',
        role: 'admin',
        favoriteSongIds: [],
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
      };
      db.users.push(adminUser);
    } else {
      adminUser.role = 'admin';
      adminUser.passwordHash = hash;
      adminUser.passwordSalt = salt;
    }

    saveDb(db);

    const token = signSession({
      userId: adminUser.id,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(req, res, token);
    res.status(201).json({ user: sanitizeUser(adminUser), token });
  });

  // Admin login via passcode (env override takes precedence over claimed fallback hash)
  app.post('/api/auth/login-admin', (req, res) => {
    const { passcode } = req.body || {};
    if (typeof passcode !== 'string' || !passcode) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu quản trị viên.' });
      return;
    }

    const db = loadDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    let valid = false;

    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (db.adminPasscodeHash && db.adminPasscodeSalt) {
      valid = verifyPassword(passcode, db.adminPasscodeHash, db.adminPasscodeSalt);
    }

    if (!valid) {
      res.status(401).json({ error: 'Mật khẩu quản trị viên không đúng.' });
      return;
    }

    let adminUser = db.users.find((u) => u.role === 'admin');
    if (!adminUser) {
      const { hash, salt } = hashPassword(passcode);
      adminUser = {
        id: 'user-admin-muse',
        username: 'admin',
        email: db.adminEmail || 'admin@muse.vn',
        displayName: 'Quản trị viên MUSE',
        role: 'admin',
        favoriteSongIds: [],
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
      };
      db.users.push(adminUser);
      saveDb(db);
    }

    const token = signSession({
      userId: adminUser.id,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    });
    setSessionCookie(req, res, token);
    res.json({ user: sanitizeUser(adminUser), token });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Upload new song (authenticated users: listener/artist submissions enter 'pending'; admin songs approve immediately)
  app.post('/api/songs', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để đăng bài hát lên MUSE.' });
      return;
    }

    const {
      title,
      artistName,
      albumId,
      albumName,
      sourceUrl,
      embedUrl,
      coverUrl,
      genre,
      mood,
      bpm,
      durationSec,
      description,
      lyrics,
      isOriginalGroupWork,
      visibility,
    } = req.body || {};

    if (
      typeof title !== 'string' ||
      typeof artistName !== 'string' ||
      typeof sourceUrl !== 'string' ||
      typeof description !== 'string'
    ) {
      res.status(400).json({ error: 'Thiếu thông tin bài hát bắt buộc.' });
      return;
    }

    const cleanTitle = title.trim().slice(0, 140);
    const cleanArtist = artistName.trim().slice(0, 100);
    const cleanSource = sourceUrl.trim().slice(0, 600);
    const cleanEmbedInput = typeof embedUrl === 'string' ? embedUrl.trim().slice(0, 700) : '';
    const cleanCover =
      typeof coverUrl === 'string' && coverUrl.trim() ? coverUrl.trim().slice(0, 600) : 'svg-preset:rose';
    const cleanDesc = description.trim().slice(0, 1000);
    const cleanLyrics = typeof lyrics === 'string' ? lyrics.trim().slice(0, 6000) : '';

    if (!cleanTitle || !cleanArtist || !cleanSource) {
      res.status(400).json({ error: 'Tên bài hát, tên nghệ sĩ và nguồn nhạc không được để trống.' });
      return;
    }

    if (!isSafeMediaUrl(cleanSource)) {
      res.status(400).json({ error: 'Nguồn bài hát phải là tệp MP3 hoặc URL YouTube/SoundCloud hợp lệ.' });
      return;
    }
    if (cleanEmbedInput && !isSafeMediaUrl(cleanEmbedInput)) {
      res.status(400).json({ error: 'Link nhúng embed không hợp lệ.' });
      return;
    }
    if (!isSafeMediaUrl(cleanCover)) {
      res.status(400).json({ error: 'Link ảnh bìa không hợp lệ.' });
      return;
    }

    const parsed = parseMusicSourceUrl(cleanSource, cleanEmbedInput);
    if (!hasPlayableSource(parsed)) {
      res.status(400).json({
        error: 'Vui lòng tải lên tệp MP3 hoặc cung cấp link YouTube / SoundCloud thực tế.',
      });
      return;
    }

    const safeGenre: Genre = ALLOWED_GENRES.includes(genre) ? genre : 'Indie Pop';
    const safeMood: Mood = ALLOWED_MOODS.includes(mood) ? mood : 'Chill đêm khuya';
    const numericBpm = Number(bpm);
    const safeBpm =
      bpm !== undefined && bpm !== null && bpm !== '' && Number.isFinite(numericBpm) && numericBpm >= 45 && numericBpm <= 220
        ? Math.round(numericBpm)
        : undefined;

    const db = loadDb();
    let artist = db.artists.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());
    let createdArtist: Artist | undefined;
    if (!artist) {
      createdArtist = {
        id: slugifyId('artist', cleanArtist),
        name: cleanArtist,
        roleLabel: isOriginalGroupWork
          ? 'Tác giả / Cover Nhóm MUSE'
          : 'Nghệ sĩ độc lập · Việt Nam',
        city: 'Việt Nam',
        bio: `${cleanArtist} — nghệ sĩ góp mặt trên nền tảng nhạc Việt độc lập MUSE.`,
        avatarUrl: cleanCover,
        followers: 1,
        verifiedIndie: currentUser.role === 'admin',
      };
      db.artists.unshift(createdArtist);
      artist = createdArtist;
    }

    let resolvedAlbumId: string | undefined;
    let resolvedAlbumName: string | undefined;
    if (typeof albumId === 'string' && albumId.trim()) {
      const matchedAlbum = db.albums.find((al) => al.id === albumId.trim());
      if (matchedAlbum) {
        resolvedAlbumId = matchedAlbum.id;
        resolvedAlbumName = matchedAlbum.title;
      }
    } else if (typeof albumName === 'string' && albumName.trim()) {
      resolvedAlbumName = albumName.trim().slice(0, 140);
    }

    const numericDuration = Number(durationSec);
    const safeDuration =
      Number.isFinite(numericDuration) && numericDuration >= 10 && numericDuration <= 1800
        ? Math.round(numericDuration)
        : 215;

    const safeVisibility: ContentVisibility = visibility === 'private' ? 'private' : 'public';
    const approvalStatus: ApprovalStatus = currentUser.role === 'admin' ? 'approved' : 'pending';

    const songId = slugifyId('song', cleanTitle);
    const newSong: Song = {
      id: songId,
      title: cleanTitle,
      artistId: artist.id,
      artistName: cleanArtist,
      ...(resolvedAlbumId ? { albumId: resolvedAlbumId } : {}),
      ...(resolvedAlbumName ? { albumName: resolvedAlbumName } : {}),
      sourceUrl: cleanSource,
      embedUrl: parsed.embedUrl,
      sourceType: parsed.sourceType,
      coverUrl: cleanCover,
      genre: safeGenre,
      mood: safeMood,
      ...(safeBpm ? { bpm: safeBpm } : {}),
      durationSec: safeDuration,
      description: cleanDesc || 'Bản thu độc lập vừa được chia sẻ trên MUSE.',
      lyrics: cleanLyrics || undefined,
      isOriginalGroupWork: Boolean(isOriginalGroupWork),
      plays: 0,
      musePlays: 0,
      likes: 0,
      releaseDate: new Date().toISOString().slice(0, 10),
      isNewRelease: true,
      isTrending: false,
      visibility: safeVisibility,
      approvalStatus,
      uploadedByUserId: currentUser.id,
      uploadedByRole: currentUser.role,
      createdAt: new Date().toISOString(),
    };

    db.songs.unshift(newSong);

    if (resolvedAlbumId) {
      const targetAlbum = db.albums.find((al) => al.id === resolvedAlbumId);
      if (targetAlbum && !targetAlbum.songIds.includes(newSong.id)) {
        targetAlbum.songIds.push(newSong.id);
      }
    }

    if (newSong.isOriginalGroupWork && approvalStatus === 'approved' && safeVisibility === 'public') {
      const origPlaylist = db.playlists.find((p) => p.id === 'pl-goc-sang-tac');
      if (origPlaylist && !origPlaylist.songIds.includes(newSong.id)) {
        origPlaylist.songIds.unshift(newSong.id);
        db.playlistSongs = buildPlaylistSongsIndex(db.playlists);
      }
    }

    saveDb(db);
    res.status(201).json({ song: newSong, artist: createdArtist });
  });

  // Update / moderate / replace audio of a song (Admin only)
  app.patch('/api/songs/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;

    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền chỉnh sửa kho nhạc.' });
      return;
    }

    const db = loadDb();
    const target = db.songs.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy bài hát.' });
      return;
    }

    const {
      title,
      artistName,
      albumId,
      albumName,
      sourceUrl,
      embedUrl,
      coverUrl,
      genre,
      mood,
      bpm,
      durationSec,
      description,
      lyrics,
      visibility,
      approvalStatus,
      isTrending,
      isNewRelease,
    } = req.body || {};

    if (typeof title === 'string' && title.trim()) {
      target.title = title.trim().slice(0, 140);
    }
    if (typeof artistName === 'string' && artistName.trim()) {
      const cleanArtist = artistName.trim().slice(0, 100);
      target.artistName = cleanArtist;
      let artist = db.artists.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());
      if (!artist) {
        artist = {
          id: slugifyId('artist', cleanArtist),
          name: cleanArtist,
          roleLabel: 'Nghệ sĩ độc lập · Việt Nam',
          city: 'Việt Nam',
          bio: `${cleanArtist} — nghệ sĩ góp mặt trên nền tảng nhạc Việt độc lập MUSE.`,
          avatarUrl: target.coverUrl,
          followers: 1,
          verifiedIndie: true,
        };
        db.artists.unshift(artist);
      }
      target.artistId = artist.id;
    }

    if (albumId !== undefined) {
      for (const al of db.albums) {
        al.songIds = al.songIds.filter((sid) => sid !== target.id);
      }
      if (typeof albumId === 'string' && albumId.trim()) {
        const matched = db.albums.find((al) => al.id === albumId.trim());
        if (matched) {
          target.albumId = matched.id;
          target.albumName = matched.title;
          matched.songIds.push(target.id);
        } else {
          delete target.albumId;
          target.albumName = typeof albumName === 'string' && albumName.trim() ? albumName.trim().slice(0, 140) : undefined;
        }
      } else {
        delete target.albumId;
        target.albumName = typeof albumName === 'string' && albumName.trim() ? albumName.trim().slice(0, 140) : undefined;
      }
    } else if (typeof albumName === 'string') {
      target.albumName = albumName.trim() ? albumName.trim().slice(0, 140) : undefined;
    }

    if (typeof sourceUrl === 'string' && sourceUrl.trim()) {
      const cleanSource = sourceUrl.trim().slice(0, 600);
      const cleanEmbedInput = typeof embedUrl === 'string' ? embedUrl.trim().slice(0, 700) : '';
      if (!isSafeMediaUrl(cleanSource) || (cleanEmbedInput && !isSafeMediaUrl(cleanEmbedInput))) {
        res.status(400).json({ error: 'Nguồn âm thanh không hợp lệ.' });
        return;
      }
      const parsed = parseMusicSourceUrl(cleanSource, cleanEmbedInput);
      if (!hasPlayableSource(parsed)) {
        res.status(400).json({ error: 'Vui lòng cung cấp file MP3 hoặc liên kết YouTube/SoundCloud hợp lệ.' });
        return;
      }
      target.sourceUrl = cleanSource;
      target.embedUrl = parsed.embedUrl;
      target.sourceType = parsed.sourceType;
    }

    if (typeof coverUrl === 'string' && coverUrl.trim()) {
      const cleanCover = coverUrl.trim().slice(0, 600);
      if (!isSafeMediaUrl(cleanCover)) {
        res.status(400).json({ error: 'Link ảnh bìa không hợp lệ.' });
        return;
      }
      target.coverUrl = cleanCover;
    }

    if (ALLOWED_GENRES.includes(genre)) target.genre = genre;
    if (ALLOWED_MOODS.includes(mood)) target.mood = mood;

    if (bpm === null || bpm === '' || bpm === 0) {
      delete target.bpm;
    } else if (bpm !== undefined) {
      const nBpm = Number(bpm);
      if (Number.isFinite(nBpm) && nBpm >= 45 && nBpm <= 220) {
        target.bpm = Math.round(nBpm);
      }
    }

    if (durationSec !== undefined) {
      const nDur = Number(durationSec);
      if (Number.isFinite(nDur) && nDur >= 10 && nDur <= 1800) {
        target.durationSec = Math.round(nDur);
      }
    }

    if (typeof description === 'string') {
      target.description = description.trim().slice(0, 1000) || target.description;
    }
    if (typeof lyrics === 'string') {
      target.lyrics = lyrics.trim() ? lyrics.trim().slice(0, 6000) : undefined;
    }
    if (visibility === 'public' || visibility === 'private') {
      target.visibility = visibility;
    }
    if (approvalStatus === 'approved' || approvalStatus === 'pending' || approvalStatus === 'rejected') {
      target.approvalStatus = approvalStatus;
    }
    if (typeof isTrending === 'boolean') target.isTrending = isTrending;
    if (typeof isNewRelease === 'boolean') target.isNewRelease = isNewRelease;

    saveDb(db);
    res.json({ song: target });
  });

  // Delete song (Admin or uploader while pending/rejected)
  app.delete('/api/songs/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    if (!currentUser && !fbAdmin.isAdmin) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    const db = loadDb();
    const target = db.songs.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy bài hát.' });
      return;
    }

    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    const isOwnerUnapproved =
      Boolean(currentUser && target.uploadedByUserId === currentUser.id) &&
      target.approvalStatus !== 'approved';

    if (!isAdmin && !isOwnerUnapproved) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền xóa bài hát đã duyệt.' });
      return;
    }

    db.songs = db.songs.filter((s) => s.id !== target.id);
    for (const al of db.albums) {
      al.songIds = al.songIds.filter((id) => id !== target.id);
    }
    for (const pl of db.playlists) {
      pl.songIds = pl.songIds.filter((id) => id !== target.id);
    }
    db.playlistSongs = buildPlaylistSongsIndex(db.playlists);
    db.favorites = db.favorites.filter((f) => f.songId !== target.id);
    db.listenHistory = db.listenHistory.filter((h) => !(h.itemType === 'song' && h.itemId === target.id));
    for (const u of db.users) {
      u.favoriteSongIds = u.favoriteSongIds.filter((id) => id !== target.id);
    }
    db.reviews = db.reviews.filter(
      (r) => !(r.targetType === 'song' && r.targetId === target.id)
    );

    saveDb(db);
    res.json({ ok: true });
  });

  // Create rating & comment for a song or the platform (Authenticated users)
  app.post('/api/reviews', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để gửi đánh giá và bình luận.' });
      return;
    }

    const { targetType, targetId, rating, comment } = req.body || {};
    if (targetType !== 'song' && targetType !== 'platform') {
      res.status(400).json({ error: 'Đối tượng đánh giá không hợp lệ.' });
      return;
    }

    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      res.status(400).json({ error: 'Vui lòng chọn số sao đánh giá từ 1 đến 5.' });
      return;
    }

    if (typeof comment !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập nội dung bình luận.' });
      return;
    }

    const cleanComment = comment.normalize('NFC').trim().slice(0, 1000);
    if (!cleanComment) {
      res.status(400).json({ error: 'Nội dung bình luận không được để trống.' });
      return;
    }

    const db = loadDb();
    let resolvedTargetId = 'muse-platform';
    if (targetType === 'song') {
      if (typeof targetId !== 'string' || !db.songs.some((s) => s.id === targetId)) {
        res.status(404).json({ error: 'Không tìm thấy bài hát để đánh giá.' });
        return;
      }
      resolvedTargetId = targetId;
    }

    const newReview: ReviewItem = {
      id: slugifyId('rev', currentUser.username),
      targetType,
      targetId: resolvedTargetId,
      userId: currentUser.id,
      authorName: currentUser.displayName,
      authorRole: currentUser.role,
      rating: numericRating,
      comment: cleanComment,
      createdAt: new Date().toISOString(),
    };

    db.reviews.unshift(newReview);
    saveDb(db);
    res.status(201).json({ review: newReview });
  });

  // Delete own review/comment (or Admin moderation)
  app.delete('/api/reviews/:id', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }

    const db = loadDb();
    const target = db.reviews.find((r) => r.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy bình luận.' });
      return;
    }

    if (currentUser.role !== 'admin' && target.userId !== currentUser.id) {
      res.status(403).json({ error: 'Bạn không có quyền xóa bình luận này.' });
      return;
    }

    db.reviews = db.reviews.filter((r) => r.id !== target.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Toggle favorite song for authenticated user (syncs user.favoriteSongIds and db.favorites)
  app.post('/api/favorites/:songId', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để lưu bài hát yêu thích vào tài khoản.' });
      return;
    }
    const db = loadDb();
    const song = db.songs.find((s) => s.id === req.params.songId);
    if (!song) {
      res.status(404).json({ error: 'Không tìm thấy bài hát.' });
      return;
    }

    const exists = currentUser.favoriteSongIds.includes(song.id);
    if (exists) {
      currentUser.favoriteSongIds = currentUser.favoriteSongIds.filter((id) => id !== song.id);
      db.favorites = db.favorites.filter(
        (f) => !(f.userId === currentUser.id && f.songId === song.id)
      );
      song.likes = Math.max(0, song.likes - 1);
    } else {
      currentUser.favoriteSongIds.unshift(song.id);
      if (!db.favorites.some((f) => f.userId === currentUser.id && f.songId === song.id)) {
        db.favorites.unshift({
          id: `${currentUser.id}__${song.id}`,
          userId: currentUser.id,
          songId: song.id,
          createdAt: new Date().toISOString(),
        });
      }
      song.likes += 1;
    }

    saveDb(db);
    res.json({
      favoriteSongIds: currentUser.favoriteSongIds,
      favorites: db.favorites.filter((f) => f.userId === currentUser.id),
      likes: song.likes,
    });
  });

  // Record listen history (owner-only)
  app.post('/api/listen-history', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    const { itemId, itemType, title, artistName, coverUrl } = req.body || {};
    if (
      typeof itemId !== 'string' ||
      (itemType !== 'song' && itemType !== 'podcast') ||
      typeof title !== 'string' ||
      typeof artistName !== 'string'
    ) {
      res.status(400).json({ error: 'Dữ liệu lịch sử nghe không hợp lệ.' });
      return;
    }

    const db = loadDb();
    const cleanCover =
      typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())
        ? coverUrl.trim()
        : 'svg-preset:rose';

    const entry: ListenHistoryEntry = {
      id: slugifyId('hist', currentUser.username),
      userId: currentUser.id,
      itemId: itemId.slice(0, 128),
      itemType,
      title: title.trim().slice(0, 160),
      artistName: artistName.trim().slice(0, 120),
      coverUrl: cleanCover,
      playedAt: new Date().toISOString(),
    };

    // Deduplicate immediate repeat and keep most recent 60 entries per user
    db.listenHistory = [
      entry,
      ...db.listenHistory.filter(
        (h) => !(h.userId === currentUser.id && h.itemId === entry.itemId && h.itemType === entry.itemType)
      ),
    ];

    const userEntries = db.listenHistory.filter((h) => h.userId === currentUser.id);
    if (userEntries.length > 60) {
      const keepIds = new Set(userEntries.slice(0, 60).map((h) => h.id));
      db.listenHistory = db.listenHistory.filter(
        (h) => h.userId !== currentUser.id || keepIds.has(h.id)
      );
    }

    saveDb(db);
    res.status(201).json({ entry });
  });

  app.delete('/api/listen-history', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    const db = loadDb();
    db.listenHistory = db.listenHistory.filter((h) => h.userId !== currentUser.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Increment real MUSE play count + daily play analytics
  app.post('/api/songs/:id/play', (req, res) => {
    const db = loadDb();
    const song = db.songs.find((s) => s.id === req.params.id);
    const skipDailyAnalytics = Boolean(req.body?.skipDailyAnalytics);
    if (song) {
      song.plays = (song.plays || 0) + 1;
      song.musePlays = (song.musePlays || 0) + 1;
      if (!skipDailyAnalytics) {
        const todayKey = new Date().toISOString().slice(0, 10);
        db.analytics.dailyPlays[todayKey] = (db.analytics.dailyPlays[todayKey] || 0) + 1;
      }
      saveDb(db);
    }
    res.json({ ok: true, musePlays: song?.musePlays || 0 });
  });

  // Record a platform visit
  app.post('/api/analytics/visit', (_req, res) => {
    const db = loadDb();
    const todayKey = new Date().toISOString().slice(0, 10);
    db.analytics.totalVisits += 1;
    db.analytics.dailyVisits[todayKey] = (db.analytics.dailyVisits[todayKey] || 0) + 1;
    saveDb(db);
    res.json({ ok: true });
  });

  // Admin-only integrated platform statistics (accessible via server admin session or verified Firebase Admin ID token)
  app.get('/api/admin/stats', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);

    if (!currentUser && !fbAdmin.isAdmin) {
      res.status(401).json({ error: 'Vui lòng đăng nhập bằng tài khoản Quản trị viên.' });
      return;
    }
    if (!fbAdmin.isAdmin && currentUser?.role !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền xem thống kê hệ thống.' });
      return;
    }

    const db = loadDb();
    const todayKey = new Date().toISOString().slice(0, 10);

    const last7Days: Array<{
      date: string;
      label: string;
      visits: number;
      plays: number;
      registrations: number;
    }> = [];

    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      const dayLabel = `${key.slice(8, 10)}/${key.slice(5, 7)}`;
      const regCount = db.users.filter((u) => u.createdAt?.slice(0, 10) === key).length;
      last7Days.push({
        date: key,
        label: i === 0 ? 'Hôm nay' : dayLabel,
        visits: db.analytics.dailyVisits[key] || 0,
        plays: db.analytics.dailyPlays[key] || 0,
        registrations: regCount,
      });
    }

    const listenerCount = db.users.filter((u) => u.role === 'listener').length;
    const artistCount = db.users.filter((u) => u.role === 'artist').length;
    const adminCount = db.users.filter((u) => u.role === 'admin').length;
    const todayRegistrations = db.users.filter(
      (u) => u.createdAt?.slice(0, 10) === todayKey
    ).length;

    const recentUsers = [...db.users]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .slice(0, 50)
      .map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        createdAt: u.createdAt,
        isPrimaryAdmin:
          u.id === 'user-admin-muse' ||
          u.email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL ||
          (Boolean(db.adminEmail) && u.email?.trim().toLowerCase() === db.adminEmail?.toLowerCase()),
      }));

    const songMusePlaysById: Record<string, number> = {};
    let songMusePlaysTotal = 0;
    for (const s of db.songs) {
      const mp = typeof s.musePlays === 'number' && s.musePlays > 0 ? Math.round(s.musePlays) : 0;
      if (mp > 0) {
        songMusePlaysById[s.id] = mp;
        songMusePlaysTotal += mp;
      }
    }
    const podcastMusePlays = db.podcasts.reduce(
      (sum, p) => sum + (typeof p.musePlays === 'number' && p.musePlays > 0 ? Math.round(p.musePlays) : 0),
      0
    );
    const totalPlays = songMusePlaysTotal + podcastMusePlays;
    const totalLikes = db.songs.reduce((sum, s) => sum + (s.likes || 0), 0);
    const pendingSongsCount = db.songs.filter((s) => s.approvalStatus === 'pending').length;
    const communityUploadedSongs = db.songs.filter(
      (s) => s.uploadedByRole && s.uploadedByRole !== 'seed'
    ).length;
    const originalGroupSongs = db.songs.filter((s) => s.isOriginalGroupWork).length;

    const topSongs = [...db.songs]
      .filter((s) => (s.musePlays || 0) > 0)
      .sort((a, b) => (b.musePlays || 0) - (a.musePlays || 0))
      .slice(0, 6)
      .map((s) => ({
        id: s.id,
        title: s.title,
        artistName: s.artistName,
        genre: s.genre,
        plays: s.musePlays || 0,
        likes: s.likes,
        sourceType: s.sourceType,
      }));

    const genreMap = new Map<Genre, { songCount: number; plays: number }>();
    for (const g of ALLOWED_GENRES) {
      genreMap.set(g, { songCount: 0, plays: 0 });
    }
    for (const s of db.songs) {
      const current = genreMap.get(s.genre) || { songCount: 0, plays: 0 };
      current.songCount += 1;
      current.plays += s.musePlays || 0;
      genreMap.set(s.genre, current);
    }
    const genreBreakdown = Array.from(genreMap.entries())
      .map(([genre, val]) => ({
        genre,
        songCount: val.songCount,
        plays: val.plays,
      }))
      .sort((a, b) => b.plays - a.plays);

    res.json({
      generatedAt: new Date().toISOString(),
      visits: {
        totalVisits: db.analytics.totalVisits,
        todayVisits: db.analytics.dailyVisits[todayKey] || 0,
        last7Days,
      },
      registrations: {
        totalUsers: db.users.length,
        listenerCount,
        artistCount,
        adminCount,
        todayRegistrations,
        recentUsers,
      },
      content: {
        totalPlays,
        todayPlays: db.analytics.dailyPlays[todayKey] || 0,
        totalLikes,
        totalSongs: db.songs.length,
        pendingSongsCount,
        communityUploadedSongs,
        originalGroupSongs,
        totalPlaylists: db.playlists.length,
        totalArtists: db.artists.length,
        totalAlbums: db.albums.length,
        totalPodcasts: db.podcasts.length,
        podcastMusePlays,
        songMusePlaysById,
        topSongs,
        genreBreakdown,
      },
    });
  });

  // Admin-only: assign or revoke member roles ('listener' | 'artist' | 'admin')
  app.patch('/api/admin/users/:userId/role', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);

    if (!currentUser && !fbAdmin.isAdmin) {
      res.status(401).json({ error: 'Vui lòng đăng nhập bằng tài khoản Quản trị viên.' });
      return;
    }
    if (!fbAdmin.isAdmin && currentUser?.role !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền phân quyền thành viên.' });
      return;
    }

    const { role } = req.body || {};
    if (role !== 'listener' && role !== 'artist' && role !== 'admin') {
      res.status(400).json({ error: 'Vai trò phân quyền không hợp lệ.' });
      return;
    }

    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.userId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy thành viên trên máy chủ.' });
      return;
    }

    const isTargetRootAdmin =
      target.id === 'user-admin-muse' ||
      target.email?.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL ||
      (Boolean(db.adminEmail) && target.email?.trim().toLowerCase() === db.adminEmail?.toLowerCase());

    if (isTargetRootAdmin && role !== 'admin') {
      res.status(403).json({ error: 'Không thể hạ quyền Quản trị viên gốc của nền tảng.' });
      return;
    }
    if (currentUser && target.id === currentUser.id && role !== 'admin') {
      res.status(403).json({ error: 'Bạn không thể tự gỡ quyền quản trị của chính mình.' });
      return;
    }

    target.role = role;
    saveDb(db);
    res.json({
      user: {
        id: target.id,
        username: target.username,
        displayName: target.displayName,
        role: target.role,
        createdAt: target.createdAt,
        isPrimaryAdmin: isTargetRootAdmin,
      },
    });
  });

  // Create custom personal or curated playlist (Authenticated users)
  app.post('/api/playlists', (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    if (!currentUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để tạo playlist mới.' });
      return;
    }

    const { title, moodOrGenre, description, coverUrl, songIds, visibility } = req.body || {};
    if (typeof title !== 'string' || typeof description !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập tên và mô tả playlist.' });
      return;
    }

    const cleanCover =
      typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())
        ? coverUrl.trim()
        : '/src/assets/images/playlist_dem_mua_1796132620238.jpg';

    const db = loadDb();
    const validIds = Array.isArray(songIds)
      ? songIds.filter((id): id is string => typeof id === 'string' && db.songs.some((s) => s.id === id))
      : [];

    const newPlaylist: Playlist = {
      id: slugifyId('pl', title.trim()),
      title: title.trim().slice(0, 120),
      moodOrGenre:
        typeof moodOrGenre === 'string' && moodOrGenre.trim()
          ? moodOrGenre.trim().slice(0, 100)
          : 'Playlist cá nhân',
      description: description.trim().slice(0, 600),
      coverUrl: cleanCover,
      songIds: validIds,
      curatorName: currentUser.displayName,
      curatorUserId: currentUser.id,
      visibility: visibility === 'private' ? 'private' : 'public',
      isPersonal: currentUser.role !== 'admin',
      createdAt: new Date().toISOString(),
    };

    db.playlists.unshift(newPlaylist);
    db.playlistSongs = buildPlaylistSongsIndex(db.playlists);
    saveDb(db);
    res.status(201).json({ playlist: newPlaylist });
  });

  // Update playlist metadata, cover, visibility, or song order (Owner or Admin only)
  app.patch('/api/playlists/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    if (!currentUser && !fbAdmin.isAdmin) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }

    const db = loadDb();
    const target = db.playlists.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy playlist.' });
      return;
    }

    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    const isOwner = Boolean(currentUser && target.curatorUserId === currentUser.id);
    if (!isAdmin && !isOwner) {
      res.status(403).json({ error: 'Bạn chỉ có thể chỉnh sửa playlist của chính mình.' });
      return;
    }

    const { title, moodOrGenre, description, coverUrl, songIds, visibility } = req.body || {};
    if (typeof title === 'string' && title.trim()) {
      target.title = title.trim().slice(0, 120);
    }
    if (typeof moodOrGenre === 'string' && moodOrGenre.trim()) {
      target.moodOrGenre = moodOrGenre.trim().slice(0, 100);
    }
    if (typeof description === 'string') {
      target.description = description.trim().slice(0, 600) || target.description;
    }
    if (typeof coverUrl === 'string' && coverUrl.trim()) {
      if (!isSafeMediaUrl(coverUrl.trim())) {
        res.status(400).json({ error: 'Link ảnh bìa không hợp lệ.' });
        return;
      }
      target.coverUrl = coverUrl.trim().slice(0, 600);
    }
    if (visibility === 'public' || visibility === 'private') {
      target.visibility = visibility;
    }
    if (Array.isArray(songIds)) {
      const seen = new Set<string>();
      const validIds: string[] = [];
      for (const rawId of songIds) {
        if (typeof rawId === 'string' && !seen.has(rawId) && db.songs.some((s) => s.id === rawId)) {
          seen.add(rawId);
          validIds.push(rawId);
        }
      }
      target.songIds = validIds.slice(0, 100);
    }

    db.playlistSongs = buildPlaylistSongsIndex(db.playlists);
    saveDb(db);
    res.json({ playlist: target });
  });

  // Delete playlist (Owner or Admin only)
  app.delete('/api/playlists/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    if (!currentUser && !fbAdmin.isAdmin) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }

    const db = loadDb();
    const target = db.playlists.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy playlist.' });
      return;
    }

    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    const isOwner = Boolean(currentUser && target.curatorUserId === currentUser.id);
    if (!isAdmin && !isOwner) {
      res.status(403).json({ error: 'Bạn chỉ có thể xóa playlist của chính mình.' });
      return;
    }

    db.playlists = db.playlists.filter((p) => p.id !== target.id);
    db.playlistSongs = buildPlaylistSongsIndex(db.playlists);
    saveDb(db);
    res.json({ ok: true });
  });

  // Albums management (Admin only)
  app.post('/api/albums', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền tạo album.' });
      return;
    }

    const { title, artistName, coverUrl, releaseYear, genre, description, songIds } = req.body || {};
    if (typeof title !== 'string' || typeof artistName !== 'string' || !title.trim() || !artistName.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập tên album và tên nghệ sĩ.' });
      return;
    }

    const cleanCover =
      typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())
        ? coverUrl.trim().slice(0, 600)
        : '/src/assets/images/album_vinyl_cover_1796738649168.jpg';

    const db = loadDb();
    const cleanArtist = artistName.trim().slice(0, 100);
    let artist = db.artists.find((a) => a.name.toLowerCase() === cleanArtist.toLowerCase());
    if (!artist) {
      artist = {
        id: slugifyId('artist', cleanArtist),
        name: cleanArtist,
        roleLabel: 'Nghệ sĩ độc lập · Việt Nam',
        city: 'Việt Nam',
        bio: `${cleanArtist} — nghệ sĩ góp mặt trên MUSE.`,
        avatarUrl: cleanCover,
        followers: 1,
        verifiedIndie: true,
      };
      db.artists.unshift(artist);
    }

    const validSongIds = Array.isArray(songIds)
      ? songIds.filter((id): id is string => typeof id === 'string' && db.songs.some((s) => s.id === id))
      : [];

    const newAlbum: Album = {
      id: slugifyId('album', title.trim()),
      title: title.trim().slice(0, 140),
      artistId: artist.id,
      artistName: cleanArtist,
      coverUrl: cleanCover,
      releaseYear: Number(releaseYear) >= 1990 && Number(releaseYear) <= 2035 ? Math.round(Number(releaseYear)) : new Date().getFullYear(),
      genre: typeof genre === 'string' && genre.trim() ? genre.trim().slice(0, 80) : 'Indie Pop',
      description: typeof description === 'string' && description.trim() ? description.trim().slice(0, 800) : 'Tuyển tập âm nhạc độc lập trên MUSE.',
      songIds: validSongIds,
      ownerUserId: currentUser?.id || fbAdmin.uid || 'admin',
      createdAt: new Date().toISOString(),
    };

    for (const sid of validSongIds) {
      const s = db.songs.find((item) => item.id === sid);
      if (s) {
        s.albumId = newAlbum.id;
        s.albumName = newAlbum.title;
      }
    }

    db.albums.unshift(newAlbum);
    saveDb(db);
    res.status(201).json({ album: newAlbum });
  });

  app.patch('/api/albums/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền chỉnh sửa album.' });
      return;
    }

    const db = loadDb();
    const target = db.albums.find((al) => al.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy album.' });
      return;
    }

    const { title, artistName, coverUrl, releaseYear, genre, description, songIds } = req.body || {};
    if (typeof title === 'string' && title.trim()) target.title = title.trim().slice(0, 140);
    if (typeof artistName === 'string' && artistName.trim()) {
      target.artistName = artistName.trim().slice(0, 100);
      const matchedArtist = db.artists.find((a) => a.name.toLowerCase() === target.artistName.toLowerCase());
      if (matchedArtist) target.artistId = matchedArtist.id;
    }
    if (typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())) {
      target.coverUrl = coverUrl.trim().slice(0, 600);
    }
    if (Number(releaseYear) >= 1990 && Number(releaseYear) <= 2035) {
      target.releaseYear = Math.round(Number(releaseYear));
    }
    if (typeof genre === 'string' && genre.trim()) target.genre = genre.trim().slice(0, 80);
    if (typeof description === 'string' && description.trim()) {
      target.description = description.trim().slice(0, 800);
    }
    if (Array.isArray(songIds)) {
      const validIds = songIds.filter((id): id is string => typeof id === 'string' && db.songs.some((s) => s.id === id));
      target.songIds = validIds;
      for (const s of db.songs) {
        if (s.albumId === target.id && !validIds.includes(s.id)) {
          delete s.albumId;
          delete s.albumName;
        } else if (validIds.includes(s.id)) {
          s.albumId = target.id;
          s.albumName = target.title;
        }
      }
    }

    saveDb(db);
    res.json({ album: target });
  });

  app.delete('/api/albums/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền xóa album.' });
      return;
    }

    const db = loadDb();
    db.albums = db.albums.filter((al) => al.id !== req.params.id);
    for (const s of db.songs) {
      if (s.albumId === req.params.id) {
        delete s.albumId;
        delete s.albumName;
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // Podcasts & Audiobooks routes
  app.post('/api/podcasts', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbUser = currentUser ? null : await verifyFirebaseUserFromHeader(req);
    if (!currentUser && !fbUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để đăng podcast / sách nói.' });
      return;
    }

    const isAdmin = currentUser?.role === 'admin' || Boolean(fbUser?.isAdmin);
    const uploaderId = currentUser?.id || fbUser?.uid || 'unknown';

    const { title, hostName, category, topic, description, coverUrl, sourceUrl, embedUrl, durationSec, visibility } = req.body || {};
    if (typeof title !== 'string' || typeof hostName !== 'string' || !title.trim() || !hostName.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập tiêu đề và tên người dẫn / tác giả.' });
      return;
    }

    const cleanCover =
      typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())
        ? coverUrl.trim().slice(0, 600)
        : '/src/assets/images/podcast_studio_mic_1796738628202.jpg';

    let finalSourceUrl = '';
    let finalEmbedUrl = '';
    let finalSourceType: Podcast['sourceType'] = 'none';

    if (typeof sourceUrl === 'string' && sourceUrl.trim()) {
      const cleanSource = sourceUrl.trim().slice(0, 600);
      const cleanEmbedInput = typeof embedUrl === 'string' ? embedUrl.trim().slice(0, 700) : '';
      if (!isSafeMediaUrl(cleanSource) || (cleanEmbedInput && !isSafeMediaUrl(cleanEmbedInput))) {
        res.status(400).json({ error: 'Nguồn âm thanh podcast không hợp lệ.' });
        return;
      }
      const parsed = parseMusicSourceUrl(cleanSource, cleanEmbedInput);
      if (parsed.sourceType === 'youtube' || parsed.sourceType === 'soundcloud' || parsed.sourceType === 'mp3') {
        finalSourceType = parsed.sourceType;
        finalSourceUrl = cleanSource;
        finalEmbedUrl = parsed.embedUrl;
      }
    }

    const safeCategory: PodcastCategory = category === 'Sách nói' ? 'Sách nói' : 'Podcast';
    const newPod: Podcast = {
      id: slugifyId('pod', title.trim()),
      title: title.trim().slice(0, 160),
      hostName: hostName.trim().slice(0, 100),
      category: safeCategory,
      topic: typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 100) : 'Âm nhạc & Đời sống',
      description:
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 1000)
          : 'Nội dung âm thanh trên MUSE.',
      coverUrl: cleanCover,
      sourceUrl: finalSourceUrl,
      embedUrl: finalEmbedUrl,
      sourceType: finalSourceType,
      durationSec: Number(durationSec) >= 10 && Number(durationSec) <= 14400 ? Math.round(Number(durationSec)) : 1200,
      plays: 0,
      musePlays: 0,
      visibility: visibility === 'private' ? 'private' : 'public',
      approvalStatus: isAdmin ? 'approved' : 'pending',
      uploadedByUserId: uploaderId,
      createdAt: new Date().toISOString(),
    };

    const db = loadDb();
    db.podcasts.unshift(newPod);
    saveDb(db);
    res.status(201).json({ podcast: newPod });
  });

  app.patch('/api/podcasts/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền chỉnh sửa podcast.' });
      return;
    }

    const db = loadDb();
    const target = db.podcasts.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy podcast / sách nói.' });
      return;
    }

    const { title, hostName, category, topic, description, coverUrl, sourceUrl, embedUrl, durationSec, visibility, approvalStatus } = req.body || {};
    if (typeof title === 'string' && title.trim()) target.title = title.trim().slice(0, 160);
    if (typeof hostName === 'string' && hostName.trim()) target.hostName = hostName.trim().slice(0, 100);
    if (category === 'Podcast' || category === 'Sách nói') target.category = category;
    if (typeof topic === 'string' && topic.trim()) target.topic = topic.trim().slice(0, 100);
    if (typeof description === 'string' && description.trim()) target.description = description.trim().slice(0, 1000);
    if (typeof coverUrl === 'string' && isSafeMediaUrl(coverUrl.trim())) target.coverUrl = coverUrl.trim().slice(0, 600);

    if (sourceUrl !== undefined) {
      if (typeof sourceUrl === 'string' && sourceUrl.trim()) {
        const cleanSource = sourceUrl.trim().slice(0, 600);
        const cleanEmbedInput = typeof embedUrl === 'string' ? embedUrl.trim().slice(0, 700) : '';
        if (!isSafeMediaUrl(cleanSource) || (cleanEmbedInput && !isSafeMediaUrl(cleanEmbedInput))) {
          res.status(400).json({ error: 'Nguồn âm thanh podcast không hợp lệ.' });
          return;
        }
        const parsed = parseMusicSourceUrl(cleanSource, cleanEmbedInput);
        if (parsed.sourceType === 'youtube' || parsed.sourceType === 'soundcloud' || parsed.sourceType === 'mp3') {
          target.sourceUrl = cleanSource;
          target.embedUrl = parsed.embedUrl;
          target.sourceType = parsed.sourceType;
        } else {
          res.status(400).json({ error: 'Nguồn âm thanh phải là tệp MP3 hoặc liên kết YouTube/SoundCloud hợp lệ.' });
          return;
        }
      } else {
        target.sourceUrl = '';
        target.embedUrl = '';
        target.sourceType = 'none';
      }
    }

    if (Number(durationSec) >= 10 && Number(durationSec) <= 14400) {
      target.durationSec = Math.round(Number(durationSec));
    }
    if (visibility === 'public' || visibility === 'private') target.visibility = visibility;
    if (approvalStatus === 'approved' || approvalStatus === 'pending' || approvalStatus === 'rejected') {
      target.approvalStatus = approvalStatus;
    }

    saveDb(db);
    res.json({ podcast: target });
  });

  app.delete('/api/podcasts/:id', async (req, res) => {
    const currentUser = getAuthenticatedUser(req);
    const fbAdmin = await verifyFirebaseAdminFromHeader(req);
    const isAdmin = currentUser?.role === 'admin' || fbAdmin.isAdmin;
    if (!currentUser && !fbAdmin.uid) {
      res.status(401).json({ error: 'Vui lòng đăng nhập.' });
      return;
    }
    if (!isAdmin) {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền xóa podcast / sách nói.' });
      return;
    }
    const db = loadDb();
    db.podcasts = db.podcasts.filter((p) => p.id !== req.params.id);
    db.listenHistory = db.listenHistory.filter((h) => !(h.itemType === 'podcast' && h.itemId === req.params.id));
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/podcasts/:id/play', (req, res) => {
    const db = loadDb();
    const pod = db.podcasts.find((p) => p.id === req.params.id);
    const skipDailyAnalytics = Boolean(req.body?.skipDailyAnalytics);
    if (pod) {
      pod.plays = (pod.plays || 0) + 1;
      pod.musePlays = (pod.musePlays || 0) + 1;
      if (!skipDailyAnalytics) {
        const todayKey = new Date().toISOString().slice(0, 10);
        db.analytics.dailyPlays[todayKey] = (db.analytics.dailyPlays[todayKey] || 0) + 1;
      }
      saveDb(db);
    }
    res.json({ ok: true, musePlays: pod?.musePlays || 0 });
  });

  // AI Mood Music Recommendation (Server-side Gemini API using gemini-4-hydrogen)
  app.post('/api/ai/recommend', async (req, res) => {
    const { moodPrompt, preferredGenre, catalogSummary: clientCatalog } = req.body || {};
    if (typeof moodPrompt !== 'string' || !moodPrompt.trim()) {
      res.status(400).json({ error: 'Hãy mô tả tâm trạng hoặc khung cảnh hiện tại của bạn.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng thêm khóa trong Settings > Secrets.',
      });
      return;
    }

    const sanitizedClientCatalog = Array.isArray(clientCatalog)
      ? clientCatalog
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as Record<string, unknown>).id === 'string' &&
              typeof (item as Record<string, unknown>).title === 'string'
          )
          .slice(0, 45)
          .map((item) => ({
            id: String(item.id).slice(0, 128),
            title: String(item.title).slice(0, 140),
            artistName: String(item.artistName || '').slice(0, 100),
            genre: String(item.genre || '').slice(0, 60),
            mood: String(item.mood || '').slice(0, 60),
            bpm: Number(item.bpm) || 92,
            description: String(item.description || '').slice(0, 300),
          }))
      : [];

    const db = loadDb();
    const catalogSummary =
      sanitizedClientCatalog.length > 0
        ? sanitizedClientCatalog
        : db.songs.slice(0, 45).map((s) => ({
            id: s.id,
            title: s.title,
            artistName: s.artistName,
            genre: s.genre,
            mood: s.mood,
            bpm: s.bpm,
            description: s.description,
          }));

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const promptText = `Tâm trạng người nghe mô tả: "${moodPrompt.trim().slice(0, 300)}".
Thể loại ưu tiên (nếu có): "${typeof preferredGenre === 'string' ? preferredGenre : 'Không giới hạn'}".
Danh sách bài hát hiện có trên nền tảng MUSE:
${JSON.stringify(catalogSummary)}

Hãy chọn từ 3 đến 5 bài hát phù hợp nhất từ danh sách trên (chỉ sử dụng đúng các giá trị "id" có trong danh sách) và giải thích ngắn gọn, tinh tế bằng tiếng Việt tự nhiên, không viết hoa tùy tiện.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
            'Bạn là biên tập viên âm nhạc của MUSE - Nền tảng nhạc Việt độc lập. Luôn viết tiếng Việt chuẩn xác, câu văn tự nhiên, không viết hoa linh tinh, tôn trọng âm nhạc indie và sinh viên Việt Nam.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              moodSummary: {
                type: Type.STRING,
                description: 'Tóm tắt ngắn 1 câu về không khí âm nhạc phù hợp với tâm trạng người nghe.',
              },
              curatorNote: {
                type: Type.STRING,
                description: 'Lời nhắn gợi mở từ biên tập viên MUSE (2 câu ngắn).',
              },
              recommendedSongs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    songId: {
                      type: Type.STRING,
                      description: 'ID chính xác của bài hát trong danh sách được cung cấp.',
                    },
                    reason: {
                      type: Type.STRING,
                      description: 'Lý do ngắn gọn vì sao bài hát hợp với tâm trạng này.',
                    },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const validIds = new Set(catalogSummary.map((s) => s.id));
      const filteredRecs = Array.isArray(parsed.recommendedSongs)
        ? parsed.recommendedSongs.filter(
            (item: { songId?: string; reason?: string }) =>
              typeof item?.songId === 'string' && validIds.has(item.songId)
          )
        : [];

      res.json({
        moodSummary: parsed.moodSummary || 'Gợi ý nhạc Việt độc lập theo cảm xúc của bạn',
        curatorNote: parsed.curatorNote || 'Thả mình theo những giai điệu phù hợp nhất lúc này.',
        recommendedSongs: filteredRecs,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể kết nối AI gợi ý lúc này.';
      res.status(502).json({ error: `Lỗi AI gợi ý nhạc: ${msg}` });
    }
  });

  // Frontend serving: Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MUSE server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
