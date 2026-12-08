export type SongSourceType = 'youtube' | 'soundcloud' | 'mp3' | 'studio' | 'none';

export type Genre =
  | 'Indie Pop'
  | 'Lo-fi / Acoustic'
  | 'Underground / Rap'
  | 'Rock / Alternative'
  | 'Nhạc Sinh Viên'
  | 'Sáng tác gốc';

export type Mood =
  | 'Chill đêm khuya'
  | 'Thanh xuân rực rỡ'
  | 'Sâu lắng suy tư'
  | 'Năng lượng đường phố'
  | 'Mộc mạc sinh viên';

export type ContentVisibility = 'public' | 'private';
export type ApprovalStatus = 'approved' | 'pending' | 'rejected';

export type AppTab =
  | 'home'
  | 'discover'
  | 'search'
  | 'artists'
  | 'albums'
  | 'playlists'
  | 'podcasts'
  | 'library'
  | 'profile'
  | 'admin';

export interface Song {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId?: string;
  albumName?: string;
  sourceUrl: string;
  embedUrl: string;
  sourceType: SongSourceType;
  coverUrl: string;
  genre: Genre;
  mood: Mood;
  bpm?: number;
  durationSec: number;
  description: string;
  lyrics?: string;
  isOriginalGroupWork?: boolean;
  plays: number;
  musePlays?: number;
  likes: number;
  releaseDate: string;
  isTrending?: boolean;
  isNewRelease?: boolean;
  visibility?: ContentVisibility;
  approvalStatus?: ApprovalStatus;
  uploadedByUserId?: string;
  uploadedByRole?: 'admin' | 'artist' | 'listener' | 'seed';
  createdAt: string;
}

export interface Album {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  coverUrl: string;
  releaseYear: number;
  genre: string;
  description: string;
  songIds: string[];
  ownerUserId?: string;
  createdAt: string;
}

export interface Playlist {
  id: string;
  title: string;
  moodOrGenre: string;
  description: string;
  coverUrl: string;
  songIds: string[];
  curatorName: string;
  curatorUserId?: string;
  visibility?: ContentVisibility;
  isPersonal?: boolean;
  createdAt: string;
}

export interface PlaylistSong {
  id: string;
  playlistId: string;
  songId: string;
  position: number;
  ownerUserId: string;
  visibility: ContentVisibility;
  addedAt: string;
}

export interface Favorite {
  id: string;
  userId: string;
  songId: string;
  createdAt: string;
}

export type PodcastCategory = 'Podcast' | 'Sách nói';

export interface Podcast {
  id: string;
  title: string;
  hostName: string;
  category: PodcastCategory;
  topic: string;
  description: string;
  coverUrl: string;
  sourceUrl: string;
  embedUrl: string;
  sourceType: 'youtube' | 'soundcloud' | 'mp3' | 'none';
  durationSec: number;
  plays: number;
  musePlays?: number;
  visibility: ContentVisibility;
  approvalStatus: ApprovalStatus;
  uploadedByUserId?: string;
  createdAt: string;
}

export interface ListenHistoryEntry {
  id: string;
  userId: string;
  itemId: string;
  itemType: 'song' | 'podcast';
  title: string;
  artistName: string;
  coverUrl: string;
  playedAt: string;
}

export interface Artist {
  id: string;
  name: string;
  roleLabel: string;
  city: string;
  bio: string;
  avatarUrl: string;
  followers: number;
  verifiedIndie: boolean;
}

export interface User {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: 'listener' | 'artist' | 'admin';
  artistBio?: string;
  favoriteSongIds: string[];
  createdAt: string;
}

export interface AiRecommendationResult {
  moodSummary: string;
  curatorNote: string;
  recommendedSongs: Array<{
    songId: string;
    reason: string;
  }>;
}

export interface CommunityMember {
  id: string;
  username: string;
  displayName: string;
  role: 'listener' | 'artist' | 'admin';
  createdAt: string;
}

export interface AdminStats {
  generatedAt: string;
  visits: {
    totalVisits: number;
    todayVisits: number;
    last7Days: Array<{
      date: string;
      label: string;
      visits: number;
      plays: number;
      registrations: number;
    }>;
  };
  registrations: {
    totalUsers: number;
    listenerCount: number;
    artistCount: number;
    adminCount: number;
    todayRegistrations: number;
    recentUsers: Array<{
      id: string;
      username?: string;
      displayName: string;
      role: 'listener' | 'artist' | 'admin';
      createdAt: string;
      isPrimaryAdmin?: boolean;
    }>;
  };
  content: {
    totalPlays: number;
    todayPlays: number;
    totalLikes: number;
    totalSongs: number;
    pendingSongsCount?: number;
    communityUploadedSongs: number;
    originalGroupSongs: number;
    totalPlaylists: number;
    totalArtists: number;
    totalAlbums?: number;
    totalPodcasts?: number;
    podcastMusePlays?: number;
    songMusePlaysById?: Record<string, number>;
    topSongs: Array<{
      id: string;
      title: string;
      artistName: string;
      genre: Genre;
      plays: number;
      likes: number;
      sourceType: SongSourceType;
    }>;
    genreBreakdown: Array<{
      genre: Genre;
      songCount: number;
      plays: number;
    }>;
  };
}

export interface ReviewItem {
  id: string;
  targetType: 'song' | 'platform';
  targetId: string;
  userId: string;
  authorName: string;
  authorRole: 'listener' | 'artist' | 'admin';
  rating: number;
  comment: string;
  createdAt: string;
}
