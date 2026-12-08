import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Podcast, Song } from '../types';
import { recordListenHistory, recordPodcastPlay, recordSongPlay } from '../services/api';
import { hasPlayableSource } from '../utils/embedParser';
import { isMuseMediaUrl, resolveMuseMediaUrl } from '../services/mediaCache';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerContextValue {
  currentSong: Song | null;
  currentItemType: 'song' | 'podcast';
  isPlaying: boolean;
  queue: Song[];
  autoRadio: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  volume: number;
  isMuted: boolean;
  currentTime: number;
  duration: number;
  audioError: string | null;
  isQueueOpen: boolean;
  isEmbedStageOpen: boolean;
  setAutoRadio: (val: boolean) => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setIsQueueOpen: (open: boolean) => void;
  setIsEmbedStageOpen: (open: boolean) => void;
  playSong: (song: Song, queueOverride?: Song[]) => void;
  playPodcast: (podcast: Podcast, queueOverride?: Podcast[]) => void;
  togglePlay: () => void;
  skipNext: () => void;
  skipPrev: () => void;
  addToQueue: (song: Song) => void;
  removeFromQueue: (songId: string) => void;
  clearQueue: () => void;
  seekTo: (seconds: number) => void;
  retryAudio: () => void;
  clearAudioError: () => void;
  startAutoRadio: (seedSong?: Song) => void;
  setAllSongsRef: (songs: Song[]) => void;
  setOnListenRecordedRef: (cb?: (entry: {
    itemId: string;
    itemType: 'song' | 'podcast';
    title: string;
    artistName: string;
    coverUrl: string;
  }) => void) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function podcastToTrack(pod: Podcast): Song {
  return {
    id: pod.id,
    title: pod.title,
    artistId: `host-${pod.id}`,
    artistName: pod.hostName,
    sourceUrl: pod.sourceUrl,
    embedUrl: pod.embedUrl,
    sourceType: pod.sourceType,
    coverUrl: pod.coverUrl,
    genre: 'Sáng tác gốc',
    mood: 'Sâu lắng suy tư',
    durationSec: pod.durationSec || 1200,
    description: pod.description,
    plays: pod.plays,
    likes: 0,
    releaseDate: pod.createdAt.slice(0, 10),
    visibility: pod.visibility,
    approvalStatus: pod.approvalStatus,
    uploadedByUserId: pod.uploadedByUserId,
    createdAt: pod.createdAt,
  };
}

function getFriendlyAudioError(mediaErr: MediaError | null): string {
  if (!mediaErr) {
    return 'Không thể tải tệp âm thanh MP3 này. Vui lòng kiểm tra kết nối hoặc thử lại.';
  }
  switch (mediaErr.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'Quá trình tải tệp âm thanh đã bị gián đoạn. Nhấn Thử lại để phát tiếp.';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'Lỗi kết nối mạng khi tải tệp MP3. Vui lòng thử lại.';
    case MediaError.MEDIA_ERR_DECODE:
      return 'Không thể giải mã tệp âm thanh này. Hãy kiểm tra lại định dạng MP3 hợp lệ.';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'Nguồn âm thanh không khả dụng hoặc định dạng MP3 không được trình duyệt hỗ trợ.';
    default:
      return 'Đã xảy ra lỗi khi phát tệp âm thanh. Nhấn Thử lại để tải lại nguồn phát.';
  }
}

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [allSongs, setAllSongs] = useState<Song[]>([]);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [currentItemType, setCurrentItemType] = useState<'song' | 'podcast'>('song');
  const [activeList, setActiveList] = useState<Song[]>([]);
  const [queue, setQueue] = useState<Song[]>([]);
  const [history, setHistory] = useState<Song[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoRadio, setAutoRadio] = useState(true);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isQueueOpen, setIsQueueOpen] = useState(false);
  const [isEmbedStageOpen, setIsEmbedStageOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingPlayRef = useRef<{
    id: string;
    itemType: 'song' | 'podcast';
    title: string;
    artistName: string;
    coverUrl: string;
    recorded: boolean;
  } | null>(null);
  const onListenRecordedRef = useRef<
    | ((entry: {
        itemId: string;
        itemType: 'song' | 'podcast';
        title: string;
        artistName: string;
        coverUrl: string;
      }) => void)
    | undefined
  >(undefined);

  const setAllSongsRef = useCallback((songs: Song[]) => {
    setAllSongs(songs);
  }, []);

  const setOnListenRecordedRef = useCallback(
    (
      cb?: (entry: {
        itemId: string;
        itemType: 'song' | 'podcast';
        title: string;
        artistName: string;
        coverUrl: string;
      }) => void
    ) => {
      onListenRecordedRef.current = cb;
    },
    []
  );

  const pickNextRadioSong = useCallback(
    (referenceSong: Song | null, excludeIds: Set<string>): Song | null => {
      const playablePool = allSongs.filter((s) => hasPlayableSource(s));
      if (playablePool.length === 0) return null;
      const candidates = playablePool.filter((s) => !excludeIds.has(s.id));
      const pool = candidates.length > 0 ? candidates : playablePool;
      if (!referenceSong) {
        return pool[Math.floor(Math.random() * pool.length)];
      }
      const scored = pool
        .map((candidate) => {
          let score = 0;
          if (candidate.mood === referenceSong.mood) score += 3;
          if (candidate.genre === referenceSong.genre) score += 2;
          if (
            typeof candidate.bpm === 'number' &&
            typeof referenceSong.bpm === 'number' &&
            Math.abs(candidate.bpm - referenceSong.bpm) <= 15
          ) {
            score += 1;
          }
          return { candidate, score: score + Math.random() * 0.5 };
        })
        .sort((a, b) => b.score - a.score);
      return scored[0]?.candidate || null;
    },
    [allSongs]
  );

  const logHistoryItem = useCallback(
    (item: { id: string; title: string; artistName: string; coverUrl: string }, itemType: 'song' | 'podcast') => {
      const entry = {
        itemId: item.id,
        itemType,
        title: item.title,
        artistName: item.artistName,
        coverUrl: item.coverUrl,
      };
      onListenRecordedRef.current?.(entry);
      void recordListenHistory(entry);
    },
    []
  );

  const startTrack = useCallback(
    (track: Song, itemType: 'song' | 'podcast', queueOverride?: Song[]) => {
      if (!hasPlayableSource(track)) {
        setAudioError('Nội dung này chưa có tệp MP3 hoặc đường dẫn phát hợp lệ.');
        setCurrentSong(track);
        setCurrentItemType(itemType);
        setIsPlaying(false);
        return;
      }

      setAudioError(null);
      setCurrentItemType(itemType);
      setCurrentSong((prev) => {
        if (prev && prev.id !== track.id) {
          setHistory((h) => [prev, ...h].slice(0, 30));
        }
        return track;
      });

      if (queueOverride) {
        const playableOverride = queueOverride.filter((item) => hasPlayableSource(item));
        setActiveList(playableOverride);
        const startIdx = playableOverride.findIndex((item) => item.id === track.id);
        const orderedUpcoming =
          startIdx >= 0
            ? playableOverride.slice(startIdx + 1)
            : playableOverride.filter((item) => item.id !== track.id);
        setQueue(orderedUpcoming);
      }

      setCurrentTime(0);
      setDuration(track.durationSec || 180);
      setIsPlaying(true);

      if (track.sourceType === 'youtube' || track.sourceType === 'soundcloud') {
        setIsEmbedStageOpen(false);
        pendingPlayRef.current = {
          id: track.id,
          itemType,
          title: track.title,
          artistName: track.artistName,
          coverUrl: track.coverUrl,
          recorded: true,
        };
        if (itemType === 'podcast') {
          void recordPodcastPlay(track.id);
        } else {
          void recordSongPlay(track.id);
        }
        logHistoryItem(track, itemType);
      } else {
        setIsEmbedStageOpen(false);
        // For MP3, defer play counting until <audio> fires onPlaying so failed loads never inflate stats
        pendingPlayRef.current = {
          id: track.id,
          itemType,
          title: track.title,
          artistName: track.artistName,
          coverUrl: track.coverUrl,
          recorded: false,
        };
      }
    },
    [logHistoryItem]
  );

  const playSong = useCallback(
    (song: Song, queueOverride?: Song[]) => {
      startTrack(song, 'song', queueOverride);
    },
    [startTrack]
  );

  const playPodcast = useCallback(
    (podcast: Podcast, queueOverride?: Podcast[]) => {
      const track = podcastToTrack(podcast);
      const list = queueOverride ? queueOverride.map(podcastToTrack) : undefined;
      startTrack(track, 'podcast', list);
    },
    [startTrack]
  );

  const skipNext = useCallback(
    (fromEnded = false) => {
      if (fromEnded && repeatMode === 'one' && currentSong) {
        setAudioError(null);
        setCurrentTime(0);
        setIsPlaying(true);
        if (currentSong.sourceType === 'mp3' && audioRef.current) {
          pendingPlayRef.current = {
            id: currentSong.id,
            itemType: currentItemType,
            title: currentSong.title,
            artistName: currentSong.artistName,
            coverUrl: currentSong.coverUrl,
            recorded: false,
          };
          audioRef.current.currentTime = 0;
          void audioRef.current.play().catch(() => {
            setAudioError('Không thể phát lại tệp âm thanh MP3 này. Nhấn Thử lại để tiếp tục.');
            setIsPlaying(false);
          });
        }
        return;
      }

      if (queue.length > 0) {
        let nextIndex = 0;
        if (isShuffle) {
          nextIndex = Math.floor(Math.random() * queue.length);
        }
        const next = queue[nextIndex];
        const rest = queue.filter((_, idx) => idx !== nextIndex);
        setQueue(rest);
        startTrack(next, currentItemType);
        return;
      }

      if (repeatMode === 'all' && activeList.length > 0) {
        const candidates = activeList.filter((item) => hasPlayableSource(item));
        if (candidates.length > 0) {
          const nextIdx = isShuffle ? Math.floor(Math.random() * candidates.length) : 0;
          const next = candidates[nextIdx];
          const remaining = candidates.filter((_, idx) => idx !== nextIdx);
          setQueue(remaining);
          startTrack(next, currentItemType);
          return;
        }
      }

      if (autoRadio && currentItemType === 'song') {
        const exclude = new Set<string>(history.slice(0, 5).map((s) => s.id));
        if (currentSong) exclude.add(currentSong.id);
        const radioTrack = pickNextRadioSong(currentSong, exclude);
        if (radioTrack) {
          startTrack(radioTrack, 'song');
          return;
        }
      }

      setIsPlaying(false);
    },
    [
      activeList,
      autoRadio,
      currentItemType,
      currentSong,
      history,
      isShuffle,
      pickNextRadioSong,
      queue,
      repeatMode,
      startTrack,
    ]
  );

  const skipPrev = useCallback(() => {
    if (currentTime > 4 && audioRef.current && currentSong?.sourceType === 'mp3') {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (history.length > 0) {
      const [prevTrack, ...rest] = history;
      setHistory(rest);
      if (currentSong) {
        setQueue((q) => [currentSong, ...q]);
      }
      setAudioError(null);
      setCurrentSong(prevTrack);
      setCurrentTime(0);
      setDuration(prevTrack.durationSec || 180);
      setIsPlaying(true);
      setIsEmbedStageOpen(false);
    }
  }, [currentSong, currentTime, history]);

  const sendYouTubeCommand = useCallback((command: 'playVideo' | 'pauseVideo') => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: command, args: [] }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage failures
    }
  }, []);

  const togglePlay = useCallback(() => {
    if (!currentSong) {
      const firstPlayable = allSongs.find((s) => hasPlayableSource(s));
      if (firstPlayable) {
        playSong(firstPlayable, allSongs.filter((s) => hasPlayableSource(s)).slice(0, 8));
      }
      return;
    }

    if (!hasPlayableSource(currentSong)) {
      setAudioError('Nội dung này chưa có nguồn âm thanh thực tế để phát.');
      setIsPlaying(false);
      return;
    }

    setAudioError(null);
    setIsPlaying((prev) => {
      const next = !prev;
      if (currentSong.sourceType === 'mp3' && audioRef.current) {
        if (next) {
          void audioRef.current.play().catch(() => {
            setAudioError('Không thể phát tệp âm thanh MP3 này. Nhấn Thử lại để tải lại.');
            setIsPlaying(false);
          });
        } else {
          audioRef.current.pause();
        }
      } else if (currentSong.sourceType === 'youtube') {
        sendYouTubeCommand(next ? 'playVideo' : 'pauseVideo');
      }
      return next;
    });
  }, [allSongs, currentSong, playSong, sendYouTubeCommand]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle((prev) => !prev);
  }, []);

  const cycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0 && isMuted) {
      setIsMuted(false);
    }
  }, [isMuted]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const addToQueue = useCallback((song: Song) => {
    if (!hasPlayableSource(song)) return;
    setQueue((prev) => {
      if (prev.some((item) => item.id === song.id)) return prev;
      return [...prev, song];
    });
  }, []);

  const removeFromQueue = useCallback((songId: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== songId));
  }, []);

  const clearQueue = useCallback(() => {
    setQueue([]);
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      setCurrentTime(seconds);
      if (currentSong?.sourceType === 'mp3' && audioRef.current) {
        audioRef.current.currentTime = seconds;
      } else if (currentSong?.sourceType === 'youtube') {
        try {
          iframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [seconds, true] }),
            '*'
          );
        } catch {
          // Ignore cross-origin seek errors
        }
      }
    },
    [currentSong]
  );

  const retryAudio = useCallback(() => {
    setAudioError(null);
    setRetryNonce((n) => n + 1);
    setIsPlaying(true);
    if (audioRef.current && currentSong?.sourceType === 'mp3') {
      audioRef.current.load();
      void audioRef.current.play().catch(() => {});
    }
  }, [currentSong]);

  const clearAudioError = useCallback(() => {
    setAudioError(null);
  }, []);

  const startAutoRadio = useCallback(
    (seedSong?: Song) => {
      setAutoRadio(true);
      const playableSongs = allSongs.filter((s) => hasPlayableSource(s));
      const base =
        (seedSong && hasPlayableSource(seedSong) ? seedSong : null) ||
        (currentSong && hasPlayableSource(currentSong) ? currentSong : null) ||
        playableSongs[0];
      if (!base) return;
      const related = playableSongs
        .filter((s) => s.id !== base.id)
        .sort((a, b) => {
          const scoreA = (a.mood === base.mood ? 2 : 0) + (a.genre === base.genre ? 1 : 0);
          const scoreB = (b.mood === base.mood ? 2 : 0) + (b.genre === base.genre ? 1 : 0);
          return scoreB - scoreA;
        })
        .slice(0, 8);
      playSong(base, [base, ...related]);
    },
    [allSongs, currentSong, playSong]
  );

  // Sync volume & mute to audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = isMuted;
  }, [volume, isMuted]);

  // Sync HTML5 <audio> strictly for uploaded direct MP3 links or muse-media:// Firestore MP3s
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;

    if (currentSong.sourceType !== 'mp3' || !currentSong.embedUrl) {
      audio.pause();
      return;
    }

    let cancelled = false;
    const syncAudio = async () => {
      try {
        const rawUrl = isMuseMediaUrl(currentSong.embedUrl)
          ? await resolveMuseMediaUrl(currentSong.embedUrl)
          : currentSong.embedUrl;

        if (cancelled) return;
        if (!rawUrl) {
          setAudioError('Không tìm thấy tệp âm thanh MP3 trên hệ thống lưu trữ. Vui lòng thử lại.');
          setIsPlaying(false);
          return;
        }

        const resolvedAudioUrl =
          rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')
            ? rawUrl
            : new URL(rawUrl, window.location.href).href;

        if (audio.src !== resolvedAudioUrl || retryNonce > 0) {
          if (audio.src !== resolvedAudioUrl) {
            audio.src = resolvedAudioUrl;
          }
          audio.load();
        }

        if (isPlaying) {
          await audio.play();
        } else {
          audio.pause();
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setAudioError('Không thể phát tệp MP3 này. Hãy kiểm tra nguồn tệp hoặc nhấn Thử lại.');
        setIsPlaying(false);
      }
    };

    void syncAudio();

    return () => {
      cancelled = true;
    };
  }, [currentSong, isPlaying, retryNonce]);

  // Progress timer for embedded YouTube/SoundCloud tracks
  useEffect(() => {
    if (!currentSong || !isPlaying || currentSong.sourceType === 'mp3') return;
    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const limit = currentSong.durationSec || 180;
        if (prev + 1 >= limit) {
          return prev;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [currentSong, isPlaying]);

  const resolvedEmbedSrc = (() => {
    if (!currentSong) return '';
    if (currentSong.sourceType === 'youtube' && currentSong.embedUrl) {
      const sep = currentSong.embedUrl.includes('?') ? '&' : '?';
      return `${currentSong.embedUrl}${sep}autoplay=1&enablejsapi=1`;
    }
    if (currentSong.sourceType === 'soundcloud' && currentSong.embedUrl) {
      return currentSong.embedUrl.replace('auto_play=false', 'auto_play=true');
    }
    return currentSong.embedUrl;
  })();

  const isIframeSource =
    currentSong?.sourceType === 'youtube' || currentSong?.sourceType === 'soundcloud';

  return (
    <PlayerContext.Provider
      value={{
        currentSong,
        currentItemType,
        isPlaying,
        queue,
        autoRadio,
        isShuffle,
        repeatMode,
        volume,
        isMuted,
        currentTime,
        duration,
        audioError,
        isQueueOpen,
        isEmbedStageOpen,
        setAutoRadio,
        toggleShuffle,
        cycleRepeatMode,
        setVolume,
        toggleMute,
        setIsQueueOpen,
        setIsEmbedStageOpen,
        playSong,
        playPodcast,
        togglePlay,
        skipNext: () => skipNext(false),
        skipPrev,
        addToQueue,
        removeFromQueue,
        clearQueue,
        seekTo,
        retryAudio,
        clearAudioError,
        startAutoRadio,
        setAllSongsRef,
        setOnListenRecordedRef,
      }}
    >
      {children}

      {/* Direct MP3 HTML5 Audio element */}
      <audio
        ref={audioRef}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          setAudioError(null);
        }}
        onPlaying={() => {
          const pending = pendingPlayRef.current;
          if (pending && !pending.recorded && currentSong && pending.id === currentSong.id) {
            pending.recorded = true;
            if (pending.itemType === 'podcast') {
              void recordPodcastPlay(pending.id);
            } else {
              void recordSongPlay(pending.id);
            }
            logHistoryItem(
              {
                id: pending.id,
                title: pending.title,
                artistName: pending.artistName,
                coverUrl: pending.coverUrl,
              },
              pending.itemType
            );
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onEnded={() => skipNext(true)}
        onError={(e) => {
          setAudioError(getFriendlyAudioError(e.currentTarget.error));
          setIsPlaying(false);
        }}
      />

      {/* Persistent Embedded Player Stage (YouTube / SoundCloud) */}
      {currentSong && isIframeSource && resolvedEmbedSrc && (
        <div
          className={`fixed right-4 bottom-24 z-40 w-[340px] sm:w-[390px] overflow-hidden rounded-[28px] transition-all duration-300 ${
            isEmbedStageOpen
              ? 'p-3 neu-extruded opacity-100 pointer-events-auto translate-y-0'
              : 'h-0 p-0 shadow-none opacity-0 pointer-events-none translate-y-4'
          }`}
          aria-hidden={!isEmbedStageOpen}
        >
          <div className="flex items-center justify-between px-2 pb-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#2D1B3D]">{currentSong.title}</p>
              <p className="truncate text-[11px] text-[#645378]">{currentSong.artistName}</p>
            </div>
            <button
              type="button"
              onClick={() => setIsEmbedStageOpen(false)}
              className="neu-btn rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[#6D28D9] shrink-0"
              aria-label="Thu gọn trình phát nhúng"
            >
              Thu gọn
            </button>
          </div>
          <div
            className={`overflow-hidden rounded-2xl ${
              currentSong.sourceType === 'soundcloud'
                ? 'h-[166px] w-full bg-[#F3EAF5]'
                : 'aspect-video w-full bg-black'
            }`}
          >
            <iframe
              ref={iframeRef}
              key={currentSong.id}
              src={resolvedEmbedSrc}
              title={`Trình phát nhúng ${currentSong.title}`}
              className="h-full w-full border-0"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        </div>
      )}
    </PlayerContext.Provider>
  );
};

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
