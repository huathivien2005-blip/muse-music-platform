// Payload-first security verification specification for MUSE Firestore rules.
// Validates structural invariants and mirrors the "Dirty Dozen" adversarial payloads.

export interface DirtyDozenCase {
  id: string;
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated song creation',
    targetPath: '/songs/song-unauth-1',
    operation: 'create',
    payload: { title: 'Bypass', uploadedByUserId: 'anon' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Non-admin self-approval bypass on song upload',
    targetPath: '/songs/song-bypass-1',
    operation: 'create',
    payload: { title: 'Self Approved', approvalStatus: 'approved', visibility: 'public' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-owner private playlist read',
    targetPath: '/playlists/pl-private-userA',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Cross-owner playlist song tampering',
    targetPath: '/playlistSongs/ps-userA-1',
    operation: 'create',
    payload: { playlistId: 'pl-userA', songId: 'song-1', ownerUserId: 'attacker' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Non-admin catalog song metadata or audio replacement',
    targetPath: '/songs/song-lan-cuoi',
    operation: 'update',
    payload: { title: 'Hijacked', sourceUrl: 'https://evil.example/a.mp3' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Self-assigned admin role escalation in user profile',
    targetPath: '/users/user-attacker',
    operation: 'create',
    payload: { id: 'user-attacker', role: 'admin', email: 'attacker@example.com' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Shadow field injection on song creation',
    targetPath: '/songs/song-shadow-1',
    operation: 'create',
    payload: { title: 'Valid Title', shadowFlag: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Cross-user listenHistory spoofing',
    targetPath: '/listenHistory/lh-spoof-1',
    operation: 'create',
    payload: { userId: 'victim-uid', itemId: 'song-1', itemType: 'song' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Orphan song review referencing nonexistent song',
    targetPath: '/reviews/rev-orphan-1',
    operation: 'create',
    payload: { targetType: 'song', targetId: 'nonexistent-song-id', rating: 4, comment: 'Nice' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Cross-user PII read attempt',
    targetPath: '/users/other-user-uid',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Path variable ID poisoning on albums',
    targetPath: '/albums/' + 'x'.repeat(200),
    operation: 'create',
    payload: { id: 'x'.repeat(200) },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unauthorized title mutation during play counter update',
    targetPath: '/songs/song-1',
    operation: 'update',
    payload: { plays: 50000, title: 'Hijacked Title' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
