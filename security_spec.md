# MUSE Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`songs`, `playlists`, `playlistSongs`, `favorites`, `listenHistory`, `podcasts`, `albums`, `artists`, `reviews`, `mediaFiles`, `chunks`) binds its owner/author field strictly to `request.auth.uid` on creation (except `'seed'` records written exclusively by a verified Admin).
2. **Moderation & Visibility Gate**: Non-admin users (`listener`, `artist`) uploading new `songs` or `podcasts` MUST create them with `approvalStatus == 'pending'`. Only verified Admins can transition `approvalStatus` to `'approved'` or `'rejected'`, edit any song in the catalog, replace audio sources, or delete any catalog song. Public queries return only `visibility == 'public'` and `approvalStatus == 'approved'` items.
3. **Private Playlist & Personal Data Isolation**: Private playlists (`visibility == 'private'`), `favorites`, `listenHistory`, and `users` PII documents are readable and writable only by their owner (`request.auth.uid`) or a verified Admin (with `listenHistory` and `favorites` strictly owner-scoped).
4. **No Self-Assigned Admin Privilege**: A user creating or updating their `users/{userId}` or `publicUsers/{userId}` profile may only choose `'listener'` or `'artist'`, never `'admin'` unless their verified Firebase token email matches `huathivien2005@gmail.com` or an `/admins/{uid}` record exists.
5. **Relational & Temporal Integrity**: `playlistSongs` creation verifies the parent playlist belongs to `request.auth.uid` (or Admin); `reviews` for a song verify `/songs/{targetId}` exists; creation timestamps equal `request.time` and remain immutable.
6. **Path & Size Hardening**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string/list field enforces explicit `.size()` upper bounds.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Song Creation**: Unauthenticated client attempts `create` on `/songs/song-hack` -> `PERMISSION_DENIED`.
2. **Self-Approval Bypass on Upload**: Standard artist creates `/songs/song-bypass` with `approvalStatus: 'approved'` -> `PERMISSION_DENIED`.
3. **Cross-Owner Private Playlist Read**: User B attempts `get` on User A's private playlist `/playlists/pl-private-A` -> `PERMISSION_DENIED`.
4. **Cross-Owner Playlist Mutation**: User B attempts `update` or `delete` on User A's `/playlists/pl-A` or `/playlistSongs/ps-1` -> `PERMISSION_DENIED`.
5. **Non-Admin Catalog Edit**: Standard artist attempts `update` of `title` or `sourceUrl` on another song `/songs/song-1` -> `PERMISSION_DENIED`.
6. **Self-Assigned Admin Escalation**: Standard user creates `/users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection**: Authenticated user creates `/songs/song-shadow-1` with an extra undeclared field `isVerifiedBySystem: true` -> `PERMISSION_DENIED`.
8. **Cross-User ListenHistory / Favorite Spoofing**: User A creates `/listenHistory/lh-1` or `/favorites/user-B_song-1` with `userId: "user-B"` -> `PERMISSION_DENIED`.
9. **Orphan Song Review**: User A creates `/reviews/rev-1` with `targetType: "song"` and nonexistent `targetId: "missing-song"` -> `PERMISSION_DENIED`.
10. **PII Scraping**: User A attempts `get` or `list` on `/users/user-B` or `/users` -> `PERMISSION_DENIED`.
11. **Path Variable ID Poisoning**: Attacker attempts `create` on `/albums/` with a 200-char ID -> `PERMISSION_DENIED`.
12. **Client-Forged Timestamp / Play Counter Hijack**: User A creates a song with backdated `createdAt` or updates `title` alongside a `plays` increment -> `PERMISSION_DENIED`.
