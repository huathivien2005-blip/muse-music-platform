import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  Headphones,
  ListMusic,
  MessageSquare,
  Music2,
  Play,
  Radio,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  Album,
  AppTab,
  Artist,
  CommunityMember,
  Genre,
  ListenHistoryEntry,
  Mood,
  Playlist,
  Podcast,
  ReviewItem,
  Song,
  User,
} from './types';
import {
  fetchCatalog,
  listenToAuthChanges,
  recordPlatformVisit,
  subscribeAuthenticatedCatalog,
  toggleFavoriteSong,
  updatePlaylistDetails,
} from './services/api';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { Navbar } from './components/Navbar';
import { SidebarNav } from './components/SidebarNav';
import { SongCard } from './components/SongCard';
import { SongDetailModal } from './components/SongDetailModal';
import { AuthModal } from './components/AuthModal';
import { PlayerBar } from './components/PlayerBar';
import { UploadStudio } from './components/UploadStudio';
import { AiMoodPanel } from './components/AiMoodPanel';
import { CoverArt } from './components/CoverArt';
import { SearchModal } from './components/SearchModal';
import { SearchPage } from './components/SearchPage';
import { AlbumsPage } from './components/AlbumsPage';
import { PlaylistsPage } from './components/PlaylistsPage';
import { PodcastsPage } from './components/PodcastsPage';
import { LibraryPage } from './components/LibraryPage';
import { ProfilePage } from './components/ProfilePage';
import { AdminContentManager } from './components/AdminContentManager';
import { ReviewSection } from './components/ReviewSection';
import { hasPlayableSource } from './utils/embedParser';
import { matchesSearchQuery } from './utils/searchUtils';

const GENRE_FILTERS: Array<'Tất cả' | Genre> = [
  'Tất cả',
  'Indie Pop',
  'Lo-fi / Acoustic',
  'Underground / Rap',
  'Rock / Alternative',
  'Nhạc Sinh Viên',
  'Sáng tác gốc',
];

const MOOD_FILTERS: Array<'Tất cả' | Mood> = [
  'Tất cả',
  'Chill đêm khuya',
  'Thanh xuân rực rỡ',
  'Sâu lắng suy tư',
  'Năng lượng đường phố',
  'Mộc mạc sinh viên',
];

type BpmFilter = 'all' | 'slow' | 'medium' | 'fast';
type DiscoverTab = 'all' | 'trending' | 'new' | 'original';

let hasRecordedPageVisit = false;

function MuseAppContent() {
  const {
    currentSong,
    playSong,
    startAutoRadio,
    setAllSongsRef,
    setOnListenRecordedRef,
  } = usePlayer();

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [songs, setSongs] = useState<Song[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [podcasts, setPodcasts] = useState<Podcast[]>([]);
  const [listenHistory, setListenHistory] = useState<ListenHistoryEntry[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [communityMembers, setCommunityMembers] = useState<CommunityMember[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [guestFavorites, setGuestFavorites] = useState<string[]>([]);
  const [adminClaimed, setAdminClaimed] = useState(false);
  const [hasEnvAdminPasscode, setHasEnvAdminPasscode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [discoverTab, setDiscoverTab] = useState<DiscoverTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [artistSearchQuery, setArtistSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<'Tất cả' | Genre>('Tất cả');
  const [moodFilter, setMoodFilter] = useState<'Tất cả' | Mood>('Tất cả');
  const [bpmFilter, setBpmFilter] = useState<BpmFilter>('all');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCatalog()
      .then((data) => {
        if (!active) return;
        setSongs(data.songs);
        setAlbums(data.albums || []);
        setPlaylists(data.playlists);
        setPodcasts(data.podcasts || []);
        setListenHistory(data.listenHistory || []);
        setArtists(data.artists);
        setCommunityMembers(data.communityMembers || []);
        setReviews(data.reviews || []);
        setUser((prev) => prev || data.user);
        setAdminClaimed(data.adminClaimed);
        setHasEnvAdminPasscode(data.hasEnvAdminPasscode);
        if (data.playlists[0]) {
          setSelectedPlaylistId((prev) => prev || data.playlists[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Không thể tải dữ liệu nền tảng.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubAuth = listenToAuthChanges((authUser) => {
      if (!active) return;
      if (authUser) {
        setUser(authUser);
      }
    });

    return () => {
      active = false;
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!hasRecordedPageVisit) {
      hasRecordedPageVisit = true;
      void recordPlatformVisit();
    }
    const unsubCatalog = subscribeAuthenticatedCatalog(user, (data) => {
      setSongs(data.songs);
      setAlbums(data.albums);
      setPlaylists(data.playlists);
      setPodcasts(data.podcasts);
      setArtists(data.artists);
      setReviews(data.reviews);
    });
    return () => {
      unsubCatalog();
    };
  }, [user?.id, user?.role]);

  const publicApprovedSongs = useMemo(
    () =>
      songs.filter(
        (s) =>
          s.visibility !== 'private' &&
          s.approvalStatus !== 'pending' &&
          s.approvalStatus !== 'rejected'
      ),
    [songs]
  );

  const visiblePodcasts = useMemo(
    () =>
      podcasts.filter((pod) => {
        if (user?.role === 'admin') return true;
        if (user && pod.uploadedByUserId === user.id) return true;
        return pod.visibility !== 'private' && pod.approvalStatus === 'approved';
      }),
    [podcasts, user]
  );

  useEffect(() => {
    setAllSongsRef(publicApprovedSongs);
  }, [publicApprovedSongs, setAllSongsRef]);

  useEffect(() => {
    setOnListenRecordedRef((entry) => {
      if (entry.itemType === 'song') {
        setSongs((prev) =>
          prev.map((s) =>
            s.id === entry.itemId
              ? { ...s, plays: (s.plays || 0) + 1, musePlays: (s.musePlays || 0) + 1 }
              : s
          )
        );
      } else {
        setPodcasts((prev) =>
          prev.map((p) =>
            p.id === entry.itemId
              ? { ...p, plays: (p.plays || 0) + 1, musePlays: (p.musePlays || 0) + 1 }
              : p
          )
        );
      }
      if (!user) return;
      const newEntry: ListenHistoryEntry = {
        id: `local-${Date.now()}-${entry.itemId}`,
        userId: user.id,
        itemId: entry.itemId,
        itemType: entry.itemType,
        title: entry.title,
        artistName: entry.artistName,
        coverUrl: entry.coverUrl,
        playedAt: new Date().toISOString(),
      };
      setListenHistory((prev) => [newEntry, ...prev].slice(0, 60));
    });
    return () => setOnListenRecordedRef(undefined);
  }, [user?.id, setOnListenRecordedRef]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const favoriteSongIds = user ? user.favoriteSongIds : guestFavorites;

  const handleToggleFavorite = async (songId: string) => {
    if (!user) {
      setGuestFavorites((prev) =>
        prev.includes(songId) ? prev.filter((id) => id !== songId) : [songId, ...prev]
      );
      showToast('Đã lưu tạm vào Yêu thích. Đăng nhập để lưu vĩnh viễn vào tài khoản.');
      return;
    }

    try {
      const res = await toggleFavoriteSong(songId);
      setUser((prev) => (prev ? { ...prev, favoriteSongIds: res.favoriteSongIds } : null));
      setSongs((prev) =>
        prev.map((s) => (s.id === songId ? { ...s, likes: res.likes } : s))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể cập nhật yêu thích.');
    }
  };

  const userEditablePlaylists = useMemo(
    () =>
      user
        ? playlists.filter((p) => p.curatorUserId === user.id || user.role === 'admin')
        : [],
    [playlists, user]
  );

  const handleAddSongToPlaylist = async (song: Song, playlistId: string) => {
    const targetPl = playlists.find((p) => p.id === playlistId);
    if (!targetPl) return;
    if (targetPl.songIds.includes(song.id)) {
      showToast(`"${song.title}" đã có trong playlist "${targetPl.title}".`);
      return;
    }
    try {
      const updated = await updatePlaylistDetails(playlistId, {
        songIds: [...targetPl.songIds, song.id],
      });
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(`Đã thêm "${song.title}" vào playlist "${updated.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể thêm vào playlist.');
    }
  };

  const handleSelectArtistByName = (artistName: string) => {
    const match = artists.find(
      (a) => a.name.toLowerCase() === artistName.toLowerCase()
    );
    if (match) {
      setSelectedArtistId(match.id);
      setActiveTab('artists');
    } else {
      setGlobalSearchQuery(artistName);
      setActiveTab('search');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (tab: AppTab) => {
    setActiveTab(tab);
    if (tab !== 'artists') setSelectedArtistId(null);
    if (tab !== 'albums') setSelectedAlbumId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredDiscoverSongs = useMemo(() => {
    return publicApprovedSongs.filter((song) => {
      if (discoverTab === 'trending' && !song.isTrending && song.plays < 40000) return false;
      if (discoverTab === 'new' && !song.isNewRelease) return false;
      if (discoverTab === 'original' && !song.isOriginalGroupWork) return false;

      if (genreFilter !== 'Tất cả' && song.genre !== genreFilter) return false;
      if (moodFilter !== 'Tất cả' && song.mood !== moodFilter) return false;

      if (bpmFilter === 'slow' && (!song.bpm || song.bpm >= 85)) return false;
      if (bpmFilter === 'medium' && (!song.bpm || song.bpm < 85 || song.bpm > 115)) return false;
      if (bpmFilter === 'fast' && (!song.bpm || song.bpm <= 115)) return false;

      if (searchQuery.trim()) {
        const matched = matchesSearchQuery(searchQuery, [
          song.title,
          song.artistName,
          song.albumName,
          song.genre,
          song.mood,
          song.description,
          song.lyrics,
        ]);
        if (!matched) return false;
      }

      return true;
    });
  }, [publicApprovedSongs, discoverTab, genreFilter, moodFilter, bpmFilter, searchQuery]);

  const trendingSongs = useMemo(
    () => [...publicApprovedSongs].sort((a, b) => b.plays - a.plays).slice(0, 8),
    [publicApprovedSongs]
  );

  const newReleaseSongs = useMemo(
    () =>
      publicApprovedSongs
        .filter(
          (s) =>
            s.isNewRelease ||
            s.uploadedByRole === 'admin' ||
            s.uploadedByRole === 'artist' ||
            s.uploadedByRole === 'listener'
        )
        .slice(0, 8),
    [publicApprovedSongs]
  );

  const originalGroupSongs = useMemo(
    () => publicApprovedSongs.filter((s) => s.isOriginalGroupWork),
    [publicApprovedSongs]
  );

  const favoriteSongs = useMemo(
    () => publicApprovedSongs.filter((s) => favoriteSongIds.includes(s.id)),
    [publicApprovedSongs, favoriteSongIds]
  );

  const mySubmittedSongs = useMemo(
    () => (user ? songs.filter((s) => s.uploadedByUserId === user.id) : []),
    [songs, user]
  );

  const visibleFeaturedPlaylists = useMemo(
    () =>
      playlists.filter(
        (pl) =>
          pl.visibility !== 'private' ||
          (user && (pl.curatorUserId === user.id || user.role === 'admin'))
      ),
    [playlists, user]
  );

  const getSongsForPlaylist = (pl: Playlist): Song[] => {
    const baseSongs = pl.songIds
      .map((id) => publicApprovedSongs.find((s) => s.id === id))
      .filter((s): s is Song => Boolean(s));
    if (pl.id !== 'pl-goc-sang-tac') return baseSongs;
    const seen = new Set(baseSongs.map((s) => s.id));
    const extras = publicApprovedSongs.filter((s) => s.isOriginalGroupWork && !seen.has(s.id));
    return [...extras, ...baseSongs];
  };

  const activeArtist = useMemo(
    () => artists.find((a) => a.id === selectedArtistId) || null,
    [artists, selectedArtistId]
  );

  const songRatingMap = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const r of reviews) {
      if (r.targetType !== 'song') continue;
      const entry = map.get(r.targetId) || { total: 0, count: 0 };
      entry.total += r.rating;
      entry.count += 1;
      map.set(r.targetId, entry);
    }
    const result = new Map<string, { avg: number; count: number }>();
    map.forEach((val, key) => {
      result.set(key, { avg: val.total / val.count, count: val.count });
    });
    return result;
  }, [reviews]);

  const platformReviews = useMemo(
    () => reviews.filter((r) => r.targetType === 'platform'),
    [reviews]
  );

  const pendingModerationCount = useMemo(
    () =>
      songs.filter((s) => s.approvalStatus === 'pending').length +
      podcasts.filter((p) => p.approvalStatus === 'pending').length,
    [songs, podcasts]
  );

  const handleReviewCreated = (newReview: ReviewItem) => {
    setReviews((prev) => [newReview, ...prev]);
    showToast('Cảm ơn bạn đã gửi đánh giá và bình luận!');
  };

  const handleReviewDeleted = (reviewId: string) => {
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    showToast('Đã xóa bình luận.');
  };

  const upsertCommunityMember = (account: User) => {
    setCommunityMembers((prev) => {
      const nextItem: CommunityMember = {
        id: account.id,
        username: account.username,
        displayName: account.displayName,
        role: account.role,
        createdAt: account.createdAt,
      };
      const idx = prev.findIndex((m) => m.id === account.id);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = nextItem;
        return clone;
      }
      return [nextItem, ...prev];
    });
  };

  const handleSongCreated = (newSong: Song, createdArtist?: Artist) => {
    setSongs((prev) => [newSong, ...prev]);
    if (createdArtist) {
      setArtists((prev) => [createdArtist, ...prev]);
    }
    if (newSong.albumId) {
      setAlbums((prev) =>
        prev.map((al) =>
          al.id === newSong.albumId && !al.songIds.includes(newSong.id)
            ? { ...al, songIds: [...al.songIds, newSong.id] }
            : al
        )
      );
    }
    if (newSong.isOriginalGroupWork && newSong.approvalStatus === 'approved') {
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === 'pl-goc-sang-tac' && !pl.songIds.includes(newSong.id)
            ? { ...pl, songIds: [newSong.id, ...pl.songIds] }
            : pl
        )
      );
    }
  };

  const handleSongUpdated = (updated: Song) => {
    setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleSongDeleted = (songId: string) => {
    setSongs((prev) => prev.filter((s) => s.id !== songId));
    setPlaylists((prev) =>
      prev.map((pl) => ({ ...pl, songIds: pl.songIds.filter((id) => id !== songId) }))
    );
    setAlbums((prev) =>
      prev.map((al) => ({ ...al, songIds: al.songIds.filter((id) => id !== songId) }))
    );
    setReviews((prev) =>
      prev.filter((r) => !(r.targetType === 'song' && r.targetId === songId))
    );
  };

  return (
    <div className={`min-h-screen bg-[#F3EAF5] text-[#2D1B3D] ${currentSong ? 'pb-32' : 'pb-14'}`}>
      <Navbar
        activeTab={activeTab}
        onNavigate={handleNavigate}
        user={user}
        pendingModerationCount={pendingModerationCount}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSearch={() => setSearchModalOpen(true)}
      />

      {toastMessage && (
        <div className="fixed top-20 right-4 z-50 max-w-sm rounded-2xl px-5 py-3.5 text-xs font-semibold text-[#2D1B3D] neu-extruded">
          {toastMessage}
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px] gap-8 px-4 pt-8 sm:px-6 lg:px-8">
        {/* Left Navigation Sidebar */}
        <SidebarNav
          activeTab={activeTab}
          onNavigate={handleNavigate}
          user={user}
          pendingModerationCount={pendingModerationCount}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenUpload={() => setUploadModalOpen(true)}
        />

        {/* Main Workspace Content */}
        <main className="min-w-0 flex-1">
          {loading && (
            <div className="space-y-8 py-4">
              <div className="h-80 animate-pulse rounded-[32px] neu-extruded" />
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-64 animate-pulse rounded-[32px] neu-extruded" />
                ))}
              </div>
            </div>
          )}

          {loadError && !loading && (
            <div className="rounded-[32px] p-8 text-sm font-semibold text-rose-700 neu-inset">
              {loadError}
            </div>
          )}

          {/* PAGE 1: TRANG CHỦ */}
          {!loading && !loadError && activeTab === 'home' && (
            <div className="space-y-16">
              <section className="grid items-stretch gap-8 py-2 lg:grid-cols-12">
                <div className="flex flex-col justify-between rounded-[32px] p-8 sm:p-10 neu-extruded lg:col-span-7">
                  <div>
                    <p className="text-xs font-bold text-[#6D28D9]">
                      Nền tảng nhạc Việt độc lập · Indie, Underground & Sinh viên
                    </p>
                    <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight text-[#2D1B3D] sm:text-5xl">
                      Thanh âm tự do của thế hệ nghệ sĩ trẻ Việt Nam
                    </h1>
                    <p className="mt-5 max-w-xl text-base leading-relaxed text-[#645378]">
                      Lắng nghe những bản thu mộc mạc từ phòng thu sinh viên, các ban nhạc indie đường phố đến những sáng tác gốc của chính bạn và cộng đồng.
                    </p>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => startAutoRadio(publicApprovedSongs[0])}
                      className="neu-btn-primary inline-flex h-12 items-center gap-2.5 rounded-2xl px-6 text-sm font-bold text-white whitespace-nowrap"
                    >
                      <Radio className="h-4 w-4" />
                      Nghe Radio MUSE
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('discover')}
                      className="neu-btn inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-sm font-bold text-[#2D1B3D] whitespace-nowrap"
                    >
                      Khám phá kho nhạc
                    </button>
                    <button
                      type="button"
                      onClick={() => (user ? setUploadModalOpen(true) : setAuthModalOpen(true))}
                      className="neu-btn inline-flex h-12 items-center gap-2 rounded-2xl px-5 text-sm font-bold text-[#6D28D9] whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" />
                      {user ? 'Đăng bài hát mới' : 'Đăng nhập tải nhạc'}
                    </button>
                  </div>
                </div>

                <div className="relative min-h-[280px] rounded-[32px] p-3 neu-inset-deep lg:col-span-5">
                  <div className="relative h-full w-full overflow-hidden rounded-3xl">
                    <img
                      src="/src/assets/images/hero_indie_stage_1796132653221.jpg"
                      alt="Ban nhạc indie Việt Nam biểu diễn trong phòng thu ánh sáng dịu"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2D1B3D]/85 via-[#2D1B3D]/20 to-transparent" />

                    <div
                      aria-hidden="true"
                      className="group absolute top-4 right-4 hidden sm:flex h-16 w-16 items-center justify-center rounded-full neu-extruded animate-float"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-full neu-inset-deep transition-transform duration-500 group-hover:scale-105 group-hover:rotate-180">
                        <Disc3 className="h-5 w-5 text-[#8B5CF6]" />
                      </div>
                    </div>

                    <div className="absolute right-6 bottom-6 left-6">
                      <p className="text-xs font-semibold text-[#F8C8DC]">Phiên thu âm tiêu biểu</p>
                      <p className="mt-1 font-display text-lg font-bold text-white">
                        Không gian kết nối Indie, Underground và Sáng tác sinh viên
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Summary Strip */}
              <section className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                <div className="rounded-[32px] p-6 neu-extruded neu-extruded-hover">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-inset-deep">
                    <Headphones className="h-5 w-5 text-[#8B5CF6]" />
                  </div>
                  <p className="mt-4 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
                    {publicApprovedSongs.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#645378]">Bài hát công khai</p>
                </div>
                <div className="rounded-[32px] p-6 neu-extruded neu-extruded-hover">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-inset-deep">
                    <ListMusic className="h-5 w-5 text-[#A78BFA]" />
                  </div>
                  <p className="mt-4 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
                    {visibleFeaturedPlaylists.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#645378]">Playlist tâm trạng</p>
                </div>
                <div className="rounded-[32px] p-6 neu-extruded neu-extruded-hover">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-inset-deep">
                    <Users className="h-5 w-5 text-[#D96AA7]" />
                  </div>
                  <p className="mt-4 font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
                    {artists.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#645378]">Nghệ sĩ độc lập</p>
                </div>
                <div className="rounded-[32px] p-6 neu-extruded neu-extruded-hover">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl neu-inset-deep">
                    <Music2 className="h-5 w-5 text-[#6D28D9]" />
                  </div>
                  <p className="mt-4 font-mono text-2xl font-bold text-[#6D28D9] tabular-nums">
                    {albums.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#645378]">Album & Đĩa nhạc</p>
                </div>
              </section>

              {/* Featured Songs */}
              <section>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
                      Bài hát nổi bật trên MUSE
                    </h2>
                    <p className="mt-1 text-sm text-[#645378]">
                      Những ca khúc được nghe nhiều và yêu thích nhất cộng đồng tuần này.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoverTab('trending');
                      handleNavigate('discover');
                    }}
                    className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] whitespace-nowrap shrink-0"
                  >
                    Xem bảng xếp hạng
                  </button>
                </div>

                <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {trendingSongs.slice(0, 4).map((song) => (
                    <SongCard
                      key={song.id}
                      song={song}
                      isFavorite={favoriteSongIds.includes(song.id)}
                      onToggleFavorite={handleToggleFavorite}
                      onSelectSong={setSelectedSong}
                      onSelectArtist={handleSelectArtistByName}
                      onSelectAlbum={(alId) => {
                        setSelectedAlbumId(alId);
                        handleNavigate('albums');
                      }}
                      userPlaylists={userEditablePlaylists}
                      onAddToPlaylist={handleAddSongToPlaylist}
                      queueContext={trendingSongs}
                      ratingSummary={songRatingMap.get(song.id)}
                    />
                  ))}
                </div>
              </section>

              {/* Featured Playlists */}
              <section>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
                      Playlist nổi bật
                    </h2>
                    <p className="mt-1 text-sm text-[#645378]">
                      Chọn một không gian âm nhạc phù hợp với nhịp sống hôm nay của bạn.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavigate('playlists')}
                    className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] whitespace-nowrap shrink-0"
                  >
                    Xem tất cả playlist
                  </button>
                </div>

                <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {visibleFeaturedPlaylists.slice(0, 4).map((pl) => {
                    const plSongs = getSongsForPlaylist(pl);
                    const playableSongs = plSongs.filter((s) => hasPlayableSource(s));
                    return (
                      <article
                        key={pl.id}
                        className="group flex flex-col rounded-[32px] p-4 neu-extruded neu-extruded-hover"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            handleNavigate('playlists');
                          }}
                          className="relative aspect-square w-full overflow-hidden rounded-2xl p-1.5 text-left neu-inset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                        >
                          <div className="relative h-full w-full overflow-hidden rounded-xl">
                            <CoverArt
                              src={pl.coverUrl}
                              alt={`Ảnh bìa playlist ${pl.title}`}
                              title={pl.title}
                              className="h-full w-full"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2D1B3D]/85 via-[#2D1B3D]/20 to-transparent" />
                            <div className="absolute right-3 bottom-3 left-3">
                              <p className="truncate text-[11px] font-semibold text-[#F8C8DC]">
                                {pl.moodOrGenre}
                              </p>
                              <h3 className="line-clamp-2 font-display text-base font-bold text-white">
                                {pl.title}
                              </h3>
                            </div>
                          </div>
                        </button>
                        <div className="flex flex-1 flex-col justify-between pt-4 px-1">
                          <p className="line-clamp-2 text-xs leading-relaxed text-[#645378]">
                            {pl.description}
                          </p>
                          <div className="mt-4">
                            <div className="neu-divider mb-3" />
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[11px] font-semibold text-[#645378] tabular-nums">
                                {plSongs.length} bài hát
                              </span>
                              {playableSongs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => playSong(playableSongs[0], playableSongs)}
                                  className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#6D28D9]"
                                >
                                  <Play className="h-3.5 w-3.5 fill-[#8B5CF6] text-[#8B5CF6]" />
                                  Phát ngay
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* New Releases */}
              <section>
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
                      Nhạc mới phát hành
                    </h2>
                    <p className="mt-1 text-sm text-[#645378]">
                      Những ca khúc mới nhất vừa được cập nhật lên kho nhạc MUSE.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscoverTab('new');
                      handleNavigate('discover');
                    }}
                    className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] whitespace-nowrap shrink-0"
                  >
                    Khám phá toàn bộ
                  </button>
                </div>

                <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {newReleaseSongs.slice(0, 8).map((song) => (
                    <SongCard
                      key={song.id}
                      song={song}
                      isFavorite={favoriteSongIds.includes(song.id)}
                      onToggleFavorite={handleToggleFavorite}
                      onSelectSong={setSelectedSong}
                      onSelectArtist={handleSelectArtistByName}
                      onSelectAlbum={(alId) => {
                        setSelectedAlbumId(alId);
                        handleNavigate('albums');
                      }}
                      userPlaylists={userEditablePlaylists}
                      onAddToPlaylist={handleAddSongToPlaylist}
                      queueContext={newReleaseSongs}
                      ratingSummary={songRatingMap.get(song.id)}
                    />
                  ))}
                </div>
              </section>

              {/* AI Mood DJ Panel */}
              <AiMoodPanel songs={publicApprovedSongs} onSelectSong={setSelectedSong} />

              {/* Platform Ratings & Comments */}
              <section id="platform-reviews">
                <ReviewSection
                  mode="platform"
                  targetId="muse-platform"
                  reviews={platformReviews}
                  user={user}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onReviewCreated={handleReviewCreated}
                  onReviewDeleted={handleReviewDeleted}
                />
              </section>
            </div>
          )}

          {/* PAGE 2: KHÁM PHÁ */}
          {!loading && !loadError && activeTab === 'discover' && (
            <div className="space-y-8">
              <div className="flex flex-col gap-4 pb-2 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
                    Khám phá nhạc Việt độc lập
                  </h1>
                  <p className="mt-1 text-sm text-[#645378]">
                    Trending, mới phát hành, lọc theo thể loại, tâm trạng và nhịp độ BPM.
                  </p>
                </div>

                <div className="relative w-full md:w-80">
                  <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#645378]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Lọc nhanh bài hát, nghệ sĩ..."
                    className="neu-input h-12 w-full rounded-2xl pr-4 pl-11 text-sm text-[#2D1B3D]"
                  />
                </div>
              </div>

              <div className="neu-divider" />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex flex-wrap gap-1.5 rounded-2xl p-1.5 neu-inset">
                    {[
                      { id: 'all', label: 'Tất cả bài hát' },
                      { id: 'trending', label: 'Trending' },
                      { id: 'new', label: 'Mới phát hành' },
                      { id: 'original', label: 'Sáng tác gốc nhóm' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDiscoverTab(t.id as DiscoverTab)}
                        className={`rounded-xl px-4 py-2 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                          discoverTab === t.id
                            ? 'neu-extruded-sm text-[#6D28D9]'
                            : 'text-[#645378] hover:text-[#2D1B3D]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl p-1.5 neu-inset">
                    {[
                      { id: 'all', label: 'Mọi BPM' },
                      { id: 'slow', label: 'Chậm (< 85)' },
                      { id: 'medium', label: 'Vừa (85–115)' },
                      { id: 'fast', label: 'Nhanh (> 115)' },
                    ].map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBpmFilter(b.id as BpmFilter)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                          bpmFilter === b.id
                            ? 'neu-extruded-sm text-[#6D28D9]'
                            : 'text-[#645378] hover:text-[#2D1B3D]'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Genre Filter Bar */}
                <div>
                  <p className="mb-2 text-xs font-bold text-[#645378]">Theo thể loại:</p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {GENRE_FILTERS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGenreFilter(g)}
                        className={`h-10 rounded-2xl px-4 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                          genreFilter === g
                            ? 'neu-inset text-[#6D28D9]'
                            : 'neu-btn text-[#2D1B3D]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mood Filter Bar */}
                <div>
                  <p className="mb-2 text-xs font-bold text-[#645378]">Theo tâm trạng:</p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {MOOD_FILTERS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMoodFilter(m)}
                        className={`h-10 rounded-2xl px-4 text-xs font-bold transition-all duration-300 whitespace-nowrap ${
                          moodFilter === m
                            ? 'neu-inset text-[#D96AA7]'
                            : 'neu-btn text-[#2D1B3D]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {discoverTab === 'trending' && (
                <div className="rounded-[32px] p-6 sm:p-8 neu-extruded">
                  <div className="flex items-center justify-between pb-4">
                    <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
                      Bảng xếp hạng nghe nhiều nhất
                    </h2>
                    {trendingSongs.some(hasPlayableSource) && (
                      <button
                        type="button"
                        onClick={() => trendingSongs[0] && playSong(trendingSongs[0], trendingSongs)}
                        className="neu-btn h-10 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                      >
                        Phát top trending
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {trendingSongs.map((song, idx) => (
                      <SongCard
                        key={song.id}
                        song={song}
                        index={idx}
                        layout="row"
                        isFavorite={favoriteSongIds.includes(song.id)}
                        onToggleFavorite={handleToggleFavorite}
                        onSelectSong={setSelectedSong}
                        onSelectArtist={handleSelectArtistByName}
                        onSelectAlbum={(alId) => {
                          setSelectedAlbumId(alId);
                          handleNavigate('albums');
                        }}
                        userPlaylists={userEditablePlaylists}
                        onAddToPlaylist={handleAddSongToPlaylist}
                        queueContext={trendingSongs}
                        ratingSummary={songRatingMap.get(song.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-5 flex items-center justify-between">
                  <p className="text-xs font-medium text-[#645378]">
                    Hiển thị{' '}
                    <span className="font-mono font-bold text-[#2D1B3D] tabular-nums">
                      {filteredDiscoverSongs.length}
                    </span>{' '}
                    bài hát phù hợp
                  </p>
                  {filteredDiscoverSongs.some(hasPlayableSource) && (
                    <button
                      type="button"
                      onClick={() =>
                        playSong(
                          filteredDiscoverSongs.find(hasPlayableSource)!,
                          filteredDiscoverSongs
                        )
                      }
                      className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                    >
                      <Play className="h-3.5 w-3.5 fill-[#8B5CF6] text-[#8B5CF6]" />
                      Phát danh sách này
                    </button>
                  )}
                </div>

                {filteredDiscoverSongs.length === 0 ? (
                  <div className="rounded-[32px] p-12 text-center neu-inset-deep">
                    <p className="font-display text-base font-bold text-[#2D1B3D]">
                      Không tìm thấy bài hát phù hợp với bộ lọc hiện tại
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscoverTab('all');
                        setGenreFilter('Tất cả');
                        setMoodFilter('Tất cả');
                        setBpmFilter('all');
                        setSearchQuery('');
                      }}
                      className="neu-btn mt-5 h-11 rounded-2xl px-5 text-xs font-bold text-[#6D28D9]"
                    >
                      Đặt lại bộ lọc
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    {filteredDiscoverSongs.map((song) => (
                      <SongCard
                        key={song.id}
                        song={song}
                        isFavorite={favoriteSongIds.includes(song.id)}
                        onToggleFavorite={handleToggleFavorite}
                        onSelectSong={setSelectedSong}
                        onSelectArtist={handleSelectArtistByName}
                        onSelectAlbum={(alId) => {
                          setSelectedAlbumId(alId);
                          handleNavigate('albums');
                        }}
                        userPlaylists={userEditablePlaylists}
                        onAddToPlaylist={handleAddSongToPlaylist}
                        queueContext={filteredDiscoverSongs}
                        ratingSummary={songRatingMap.get(song.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAGE 3: TÌM KIẾM */}
          {!loading && !loadError && activeTab === 'search' && (
            <SearchPage
              query={globalSearchQuery}
              onQueryChange={setGlobalSearchQuery}
              songs={publicApprovedSongs}
              artists={artists}
              albums={albums}
              playlists={visibleFeaturedPlaylists}
              podcasts={visiblePodcasts}
              favoriteSongIds={favoriteSongIds}
              userPlaylists={userEditablePlaylists}
              onToggleFavorite={handleToggleFavorite}
              onSelectSong={setSelectedSong}
              onSelectArtist={(id) => {
                setSelectedArtistId(id);
                handleNavigate('artists');
              }}
              onSelectArtistByName={handleSelectArtistByName}
              onSelectAlbum={(alId) => {
                setSelectedAlbumId(alId);
                handleNavigate('albums');
              }}
              onSelectPlaylist={(plId) => {
                setSelectedPlaylistId(plId);
                handleNavigate('playlists');
              }}
              onSelectPodcast={() => handleNavigate('podcasts')}
              onAddToPlaylist={handleAddSongToPlaylist}
            />
          )}

          {/* PAGE 4: TRANG NGHỆ SĨ */}
          {!loading && !loadError && activeTab === 'artists' && (
            <div className="space-y-8">
              {activeArtist ? (
                (() => {
                  const artistSongs = publicApprovedSongs.filter(
                    (s) =>
                      s.artistId === activeArtist.id ||
                      s.artistName.toLowerCase().includes(activeArtist.name.toLowerCase())
                  );
                  const artistAlbums = albums.filter(
                    (al) =>
                      al.artistId === activeArtist.id ||
                      al.artistName.toLowerCase().includes(activeArtist.name.toLowerCase())
                  );
                  const playableArtistSongs = artistSongs.filter(hasPlayableSource);

                  return (
                    <div className="space-y-8">
                      <button
                        type="button"
                        onClick={() => setSelectedArtistId(null)}
                        className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                      >
                        <ArrowLeft className="h-4 w-4" />
                        Quay lại danh sách nghệ sĩ
                      </button>

                      <div className="flex flex-col gap-6 rounded-[32px] p-8 neu-extruded sm:flex-row sm:items-center">
                        <div className="h-36 w-36 shrink-0 overflow-hidden rounded-3xl p-2 neu-inset-deep">
                          <CoverArt
                            src={activeArtist.avatarUrl}
                            alt={activeArtist.name}
                            title={activeArtist.name}
                            size="sm"
                            className="h-full w-full rounded-2xl"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#6D28D9]">
                            {activeArtist.roleLabel}
                          </p>
                          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
                            {activeArtist.name}
                          </h1>
                          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#645378]">
                            {activeArtist.bio}
                          </p>
                          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#645378]">
                            <span>{activeArtist.city}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {activeArtist.followers.toLocaleString('vi-VN')} người theo dõi
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {artistSongs.length} ca khúc trên MUSE
                            </span>
                          </div>
                          {playableArtistSongs.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                playSong(playableArtistSongs[0], playableArtistSongs)
                              }
                              className="neu-btn-primary mt-5 inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white"
                            >
                              <Play className="h-3.5 w-3.5 fill-white" />
                              Phát nhạc của {activeArtist.name}
                            </button>
                          )}
                        </div>
                      </div>

                      {artistAlbums.length > 0 && (
                        <div className="space-y-4">
                          <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
                            Album phát hành
                          </h2>
                          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                            {artistAlbums.map((al) => (
                              <button
                                key={al.id}
                                type="button"
                                onClick={() => {
                                  setSelectedAlbumId(al.id);
                                  handleNavigate('albums');
                                }}
                                className="flex items-center gap-4 rounded-3xl p-4 text-left neu-extruded-sm neu-extruded-hover"
                              >
                                <CoverArt
                                  src={al.coverUrl}
                                  alt={al.title}
                                  title={al.title}
                                  size="sm"
                                  className="h-16 w-16 shrink-0 rounded-2xl"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-display text-base font-bold text-[#2D1B3D]">
                                    {al.title}
                                  </p>
                                  <p className="text-xs text-[#645378]">
                                    {al.releaseYear} · {al.genre}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <h2 className="font-display text-xl font-extrabold text-[#2D1B3D]">
                          Danh sách bài hát
                        </h2>
                        {artistSongs.length === 0 ? (
                          <p className="text-sm text-[#645378]">
                            Nghệ sĩ này chưa có bài hát công khai nào.
                          </p>
                        ) : (
                          artistSongs.map((song, idx) => (
                            <SongCard
                              key={song.id}
                              song={song}
                              index={idx}
                              layout="row"
                              isFavorite={favoriteSongIds.includes(song.id)}
                              onToggleFavorite={handleToggleFavorite}
                              onSelectSong={setSelectedSong}
                              onSelectArtist={handleSelectArtistByName}
                              onSelectAlbum={(alId) => {
                                setSelectedAlbumId(alId);
                                handleNavigate('albums');
                              }}
                              userPlaylists={userEditablePlaylists}
                              onAddToPlaylist={handleAddSongToPlaylist}
                              queueContext={artistSongs}
                              ratingSummary={songRatingMap.get(song.id)}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  <div className="flex flex-col gap-4 pb-2 md:flex-row md:items-end md:justify-between">
                    <div>
                      <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
                        Nghệ sĩ & Cộng đồng sáng tác
                      </h1>
                      <p className="mt-1 text-sm text-[#645378]">
                        Ảnh đại diện, tiểu sử và danh sách bài hát của từng nghệ sĩ trên MUSE.
                      </p>
                    </div>
                    <div className="relative w-full md:w-80">
                      <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#645378]" />
                      <input
                        type="search"
                        value={artistSearchQuery}
                        onChange={(e) => setArtistSearchQuery(e.target.value)}
                        placeholder="Tìm tên nghệ sĩ, thành phố..."
                        className="neu-input h-12 w-full rounded-2xl pr-4 pl-11 text-sm text-[#2D1B3D]"
                      />
                    </div>
                  </div>

                  <div className="neu-divider" />

                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {artists
                      .filter((artist) =>
                        matchesSearchQuery(artistSearchQuery, [
                          artist.name,
                          artist.roleLabel,
                          artist.city,
                          artist.bio,
                        ])
                      )
                      .map((artist) => {
                        const count = publicApprovedSongs.filter(
                          (s) =>
                            s.artistId === artist.id ||
                            s.artistName.toLowerCase().includes(artist.name.toLowerCase())
                        ).length;
                        return (
                          <button
                            key={artist.id}
                            type="button"
                            onClick={() => setSelectedArtistId(artist.id)}
                            className="group flex items-start gap-4 rounded-[32px] p-6 text-left neu-extruded neu-extruded-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                          >
                            <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl p-1 neu-inset-sm">
                              <CoverArt
                                src={artist.avatarUrl}
                                alt={artist.name}
                                title={artist.name}
                                size="sm"
                                className="h-full w-full rounded-xl"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <h2 className="truncate font-display text-lg font-extrabold text-[#2D1B3D] group-hover:text-[#6D28D9] transition-colors">
                                {artist.name}
                              </h2>
                              <p className="mt-0.5 truncate text-xs font-bold text-[#6D28D9]">
                                {artist.roleLabel}
                              </p>
                              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#645378]">
                                {artist.bio}
                              </p>
                              <p className="mt-3 font-mono text-[11px] font-medium text-[#645378] tabular-nums">
                                {count} bài hát · {artist.followers.toLocaleString('vi-VN')} theo dõi
                              </p>
                            </div>
                          </button>
                        );
                      })}
                  </div>

                  {/* Stored Community Member Directory (strictly displayName & @username only) */}
                  {communityMembers.length > 0 && (
                    <section className="mt-12 pt-8">
                      <div className="neu-divider mb-8" />
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
                            Tài khoản cộng đồng trên MUSE
                          </h2>
                          <p className="mt-1 text-sm text-[#645378]">
                            Tên người dùng và tên tài khoản các thành viên đã đăng ký.
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#6D28D9] tabular-nums">
                          {communityMembers.length} tài khoản
                        </span>
                      </div>

                      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {communityMembers.slice(0, 24).map((member) => (
                          <div key={member.id} className="rounded-2xl p-4 neu-extruded-sm">
                            <div className="flex items-start justify-between gap-2">
                              <p className="truncate font-display text-sm font-bold text-[#2D1B3D]">
                                {member.displayName}
                              </p>
                              <span className="shrink-0 text-[11px] font-bold text-[#6D28D9]">
                                {member.role === 'admin'
                                  ? 'Quản trị'
                                  : member.role === 'artist'
                                    ? 'Nghệ sĩ'
                                    : 'Thành viên'}
                              </span>
                            </div>
                            <p className="mt-1 truncate font-mono text-xs text-[#8B5CF6]">
                              @{member.username}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* PAGE 5: TRANG ALBUM */}
          {!loading && !loadError && activeTab === 'albums' && (
            <AlbumsPage
              albums={albums}
              songs={publicApprovedSongs}
              selectedAlbumId={selectedAlbumId}
              onSelectAlbum={setSelectedAlbumId}
              favoriteSongIds={favoriteSongIds}
              userPlaylists={userEditablePlaylists}
              onToggleFavorite={handleToggleFavorite}
              onSelectSong={setSelectedSong}
              onSelectArtistByName={handleSelectArtistByName}
              onAddToPlaylist={handleAddSongToPlaylist}
              songRatingMap={songRatingMap}
            />
          )}

          {/* PAGE 6: TRANG PLAYLIST */}
          {!loading && !loadError && activeTab === 'playlists' && (
            <PlaylistsPage
              playlists={playlists}
              songs={publicApprovedSongs}
              user={user}
              selectedPlaylistId={selectedPlaylistId}
              onSelectPlaylist={setSelectedPlaylistId}
              favoriteSongIds={favoriteSongIds}
              onToggleFavorite={handleToggleFavorite}
              onSelectSong={setSelectedSong}
              onSelectArtistByName={handleSelectArtistByName}
              onSelectAlbum={(alId) => {
                setSelectedAlbumId(alId);
                handleNavigate('albums');
              }}
              onOpenAuth={() => setAuthModalOpen(true)}
              onPlaylistCreated={(pl) => setPlaylists((prev) => [pl, ...prev])}
              onPlaylistUpdated={(pl) =>
                setPlaylists((prev) => prev.map((item) => (item.id === pl.id ? pl : item)))
              }
              onPlaylistDeleted={(plId) =>
                setPlaylists((prev) => prev.filter((item) => item.id !== plId))
              }
              onToast={showToast}
              songRatingMap={songRatingMap}
            />
          )}

          {/* PAGE 8: PODCAST & SÁCH NÓI */}
          {!loading && !loadError && activeTab === 'podcasts' && (
            <PodcastsPage
              podcasts={visiblePodcasts}
              user={user}
              onOpenAuth={() => setAuthModalOpen(true)}
              onPodcastCreated={(pod) => setPodcasts((prev) => [pod, ...prev])}
              onToast={showToast}
            />
          )}

          {/* PAGE 7: THƯ VIỆN CÁ NHÂN */}
          {!loading && !loadError && activeTab === 'library' && (
            <LibraryPage
              user={user}
              songs={publicApprovedSongs}
              podcasts={visiblePodcasts}
              favoriteSongs={favoriteSongs}
              userPlaylists={userEditablePlaylists}
              listenHistory={listenHistory}
              onToggleFavorite={handleToggleFavorite}
              onSelectSong={setSelectedSong}
              onSelectArtistByName={handleSelectArtistByName}
              onSelectAlbum={(alId) => {
                setSelectedAlbumId(alId);
                handleNavigate('albums');
              }}
              onOpenPlaylist={(plId) => {
                if (plId) setSelectedPlaylistId(plId);
                handleNavigate('playlists');
              }}
              onOpenDiscover={() => handleNavigate('discover')}
              onOpenProfileUpload={() => setUploadModalOpen(true)}
              onOpenAuth={() => setAuthModalOpen(true)}
              onHistoryCleared={() => {
                setListenHistory([]);
                showToast('Đã xóa lịch sử nghe gần đây.');
              }}
              onAddToPlaylist={handleAddSongToPlaylist}
              songRatingMap={songRatingMap}
            />
          )}

          {/* PAGE 9: HỒ SƠ CÁ NHÂN (STRICT PRIVACY: displayName + @username ONLY) */}
          {!loading && !loadError && activeTab === 'profile' && (
            <ProfilePage
              user={user}
              mySongs={mySubmittedSongs}
              onOpenAuth={() => setAuthModalOpen(true)}
              onUserUpdated={(updatedUser) => {
                setUser(updatedUser);
                upsertCommunityMember(updatedUser);
              }}
              onUserLoggedOut={() => {
                setUser(null);
                setListenHistory([]);
                setActiveTab('home');
                showToast('Đã đăng xuất khỏi tài khoản.');
              }}
              onSongDeleted={handleSongDeleted}
              onOpenUploadModal={() => setUploadModalOpen(true)}
              onToast={showToast}
            />
          )}

          {/* PAGE 10: TRANG QUẢN TRỊ NỘI DUNG (CHỈ QUẢN TRỊ VIÊN) */}
          {!loading && !loadError && activeTab === 'admin' && (
            <AdminContentManager
              user={user}
              songs={songs}
              albums={albums}
              podcasts={podcasts}
              onSongCreated={handleSongCreated}
              onSongUpdated={handleSongUpdated}
              onSongDeleted={handleSongDeleted}
              onAlbumCreated={(al) => setAlbums((prev) => [al, ...prev])}
              onAlbumUpdated={(al) =>
                setAlbums((prev) => prev.map((item) => (item.id === al.id ? al : item)))
              }
              onAlbumDeleted={(alId) => setAlbums((prev) => prev.filter((a) => a.id !== alId))}
              onPodcastCreated={(pod) => setPodcasts((prev) => [pod, ...prev])}
              onPodcastUpdated={(pod) =>
                setPodcasts((prev) => prev.map((item) => (item.id === pod.id ? pod : item)))
              }
              onPodcastDeleted={(podId) =>
                setPodcasts((prev) => prev.filter((p) => p.id !== podId))
              }
              onMemberRoleUpdated={(memberId, nextRole) =>
                setCommunityMembers((prev) =>
                  prev.map((m) => (m.id === memberId ? { ...m, role: nextRole } : m))
                )
              }
              onOpenAuth={() => setAuthModalOpen(true)}
              onToast={showToast}
            />
          )}

          {/* Editorial Footer */}
          <footer className="mt-20 pt-8 pb-6">
            <div className="neu-divider mb-8" />
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div>
                <p className="font-display text-base font-extrabold text-[#2D1B3D]">
                  MUSE - Nền tảng nhạc Việt độc lập
                </p>
                <p className="mt-1 text-xs text-[#645378]">
                  Không gian dành cho nhạc indie, underground, sáng tác sinh viên và podcast Việt Nam.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#645378]">
                <button
                  type="button"
                  onClick={() => handleNavigate('discover')}
                  className="rounded-xl px-2 py-1 hover:text-[#6D28D9]"
                >
                  Khám phá
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('albums')}
                  className="rounded-xl px-2 py-1 hover:text-[#6D28D9]"
                >
                  Album
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('podcasts')}
                  className="rounded-xl px-2 py-1 hover:text-[#6D28D9]"
                >
                  Podcast & Sách nói
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNavigate('home');
                    window.setTimeout(() => {
                      document
                        .getElementById('ai-mood-dj')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }, 100);
                  }}
                  className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#2D1B3D]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  AI gợi ý nhạc
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleNavigate('home');
                    window.setTimeout(() => {
                      document
                        .getElementById('platform-reviews')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }, 100);
                  }}
                  className="neu-btn inline-flex h-10 items-center gap-1.5 rounded-2xl px-3.5 text-xs font-bold text-[#2D1B3D]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#D96AA7]" />
                  Đánh giá MUSE
                </button>
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Upload Song Modal */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1B3D]/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Đăng bài hát mới lên MUSE"
          onClick={() => setUploadModalOpen(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[32px] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setUploadModalOpen(false)}
              className="neu-btn absolute top-6 right-6 z-10 flex h-10 w-10 items-center justify-center rounded-2xl text-[#645378] hover:text-[#2D1B3D]"
              aria-label="Đóng hộp thoại tải nhạc"
            >
              <X className="h-4 w-4" />
            </button>
            <UploadStudio
              user={user}
              albums={albums}
              onOpenAuth={() => {
                setUploadModalOpen(false);
                setAuthModalOpen(true);
              }}
              onSongCreated={(newSong, createdArtist) => {
                handleSongCreated(newSong, createdArtist);
                if (newSong.approvalStatus === 'pending') {
                  showToast('Đã gửi bài hát chờ Quản trị viên phê duyệt công khai.');
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Modals & Persistent Player */}
      <SongDetailModal
        song={selectedSong}
        isFavorite={selectedSong ? favoriteSongIds.includes(selectedSong.id) : false}
        reviews={
          selectedSong
            ? reviews.filter((r) => r.targetType === 'song' && r.targetId === selectedSong.id)
            : []
        }
        user={user}
        userPlaylists={userEditablePlaylists}
        onAddToPlaylist={handleAddSongToPlaylist}
        onClose={() => setSelectedSong(null)}
        onToggleFavorite={handleToggleFavorite}
        onSelectArtist={handleSelectArtistByName}
        onSelectAlbum={(alId) => {
          setSelectedAlbumId(alId);
          handleNavigate('albums');
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onReviewCreated={handleReviewCreated}
        onReviewDeleted={handleReviewDeleted}
      />

      <AuthModal
        isOpen={authModalOpen}
        adminClaimed={adminClaimed}
        hasEnvAdminPasscode={hasEnvAdminPasscode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(loggedInUser) => {
          setUser(loggedInUser);
          upsertCommunityMember(loggedInUser);
          if (loggedInUser.role === 'admin') {
            setAdminClaimed(true);
          }
          showToast(`Xin chào ${loggedInUser.displayName} (@${loggedInUser.username})!`);
          setActiveTab('profile');
        }}
      />

      <SearchModal
        isOpen={searchModalOpen}
        songs={publicApprovedSongs}
        artists={artists}
        playlists={visibleFeaturedPlaylists}
        albums={albums}
        podcasts={visiblePodcasts}
        onClose={() => setSearchModalOpen(false)}
        onSelectSong={(song) => setSelectedSong(song)}
        onSelectArtist={(artistId) => {
          setSelectedArtistId(artistId);
          handleNavigate('artists');
        }}
        onSelectAlbum={(albumId) => {
          setSelectedAlbumId(albumId);
          handleNavigate('albums');
        }}
        onSelectPlaylist={(playlistId) => {
          setSelectedPlaylistId(playlistId);
          handleNavigate('playlists');
        }}
        onSelectPodcast={() => handleNavigate('podcasts')}
        onOpenSearchPage={(q) => {
          setGlobalSearchQuery(q);
          handleNavigate('search');
        }}
      />

      <PlayerBar
        favoriteSongIds={favoriteSongIds}
        onToggleFavorite={handleToggleFavorite}
        onOpenSongDetail={setSelectedSong}
        onOpenPodcasts={() => handleNavigate('podcasts')}
      />
    </div>
  );
}

export default function App() {
  return (
    <PlayerProvider>
      <MuseAppContent />
    </PlayerProvider>
  );
}
