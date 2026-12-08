import React from 'react';
import {
  AlertCircle,
  Heart,
  ListMusic,
  MonitorPlay,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { CoverArt } from './CoverArt';
import { formatDuration } from '../utils/embedParser';
import type { Song } from '../types';

interface PlayerBarProps {
  favoriteSongIds: string[];
  onToggleFavorite: (songId: string) => void;
  onOpenSongDetail: (song: Song) => void;
  onOpenPodcasts?: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  favoriteSongIds,
  onToggleFavorite,
  onOpenSongDetail,
  onOpenPodcasts,
}) => {
  const {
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
    togglePlay,
    skipNext,
    skipPrev,
    removeFromQueue,
    clearQueue,
    seekTo,
    retryAudio,
    clearAudioError,
  } = usePlayer();

  if (!currentSong) return null;

  const isFavorite = currentItemType === 'song' && favoriteSongIds.includes(currentSong.id);
  const safeDuration = Math.max(duration || currentSong.durationSec || 180, 1);
  const progressPct = Math.min(100, (currentTime / safeDuration) * 100);
  const volumePct = isMuted ? 0 : Math.round(volume * 100);
  const hasExternalEmbed =
    currentSong.sourceType === 'youtube' || currentSong.sourceType === 'soundcloud';

  const handleOpenItem = () => {
    if (currentItemType === 'podcast') {
      onOpenPodcasts?.();
    } else {
      onOpenSongDetail(currentSong);
    }
  };

  const repeatLabel =
    repeatMode === 'one'
      ? 'Đang lặp 1 bài'
      : repeatMode === 'all'
        ? 'Đang lặp toàn bộ danh sách'
        : 'Bật lặp lại';

  return (
    <>
      {/* Clear Audio Error Banner with Retry */}
      {audioError && (
        <div
          role="alert"
          className="fixed right-4 bottom-24 left-4 z-50 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-700 neu-extruded sm:left-auto"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span className="line-clamp-2">{audioError}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={retryAudio}
              className="neu-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-bold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Thử lại
            </button>
            <button
              type="button"
              onClick={clearAudioError}
              className="neu-btn flex h-8 w-8 items-center justify-center rounded-xl text-[#645378] hover:text-[#2D1B3D]"
              aria-label="Đóng thông báo lỗi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Queue Drawer */}
      {isQueueOpen && (
        <aside
          className="fixed right-4 bottom-24 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-[32px] p-5 neu-extruded"
          aria-label="Hàng đợi phát nhạc"
        >
          <div className="flex items-center justify-between pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#2D1B3D]">Hàng đợi phát</h3>
              <p className="text-[11px] text-[#645378]">
                {autoRadio ? 'Radio tự động đang bật' : 'Phát hết hàng đợi sẽ dừng'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={clearQueue}
                  className="text-[11px] font-semibold text-[#6D28D9] hover:underline"
                >
                  Xóa hết
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsQueueOpen(false)}
                className="neu-btn flex h-8 w-8 items-center justify-center rounded-xl text-[#645378] hover:text-[#2D1B3D]"
                aria-label="Đóng hàng đợi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="neu-divider mb-3" />

          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            <div className="rounded-2xl p-3 neu-inset">
              <p className="text-[10px] font-bold text-[#6D28D9]">Đang phát</p>
              <p className="truncate text-xs font-bold text-[#2D1B3D]">{currentSong.title}</p>
              <p className="truncate text-[11px] text-[#645378]">{currentSong.artistName}</p>
            </div>

            {queue.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#645378]">
                {autoRadio
                  ? 'Hàng đợi trống — Radio MUSE sẽ tự chọn bài hợp gu tiếp theo.'
                  : 'Chưa có bài hát tiếp theo trong hàng đợi.'}
              </p>
            ) : (
              queue.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2 neu-extruded-sm transition-transform duration-300 hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => playSong(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-[#2D1B3D] hover:text-[#6D28D9]">
                      {item.title}
                    </p>
                    <p className="truncate text-[11px] text-[#645378]">
                      {item.artistName}
                      {item.bpm ? ` · ${item.bpm} BPM` : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFromQueue(item.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#645378] hover:text-rose-600"
                    aria-label={`Xóa ${item.title} khỏi hàng đợi`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Persistent Bottom Player Bar */}
      <div className="fixed right-0 bottom-0 left-0 z-40 bg-[#F3EAF5]/95 shadow-[0_-10px_24px_rgba(191,166,204,0.45)] backdrop-blur-md">
        <div className="mx-auto flex h-18 sm:h-[82px] max-w-7xl items-center justify-between gap-3 px-3 sm:px-6">
          {/* Left: Track Info */}
          <div className="flex min-w-0 flex-1 items-center gap-3 sm:max-w-[260px]">
            <button
              type="button"
              onClick={handleOpenItem}
              className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl p-0.5 neu-extruded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              aria-label={`Xem chi tiết ${currentSong.title}`}
            >
              <CoverArt
                src={currentSong.coverUrl}
                alt={`Ảnh bìa ${currentSong.title}`}
                title={currentSong.title}
                size="sm"
                className="h-full w-full rounded-xl"
              />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={handleOpenItem}
                className="block w-full truncate text-left text-xs sm:text-sm font-bold text-[#2D1B3D] hover:text-[#6D28D9]"
              >
                {currentSong.title}
              </button>
              <p className="truncate text-[11px] text-[#645378]">{currentSong.artistName}</p>
            </div>
            {currentItemType === 'song' && (
              <button
                type="button"
                onClick={() => onToggleFavorite(currentSong.id)}
                className={`hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${
                  isFavorite
                    ? 'neu-inset-sm text-[#D96AA7]'
                    : 'neu-btn text-[#645378] hover:text-[#6D28D9]'
                }`}
                aria-label={isFavorite ? 'Bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}
              >
                <Heart className={`h-4 w-4 ${isFavorite ? 'fill-[#F0A6CA] text-[#D96AA7]' : ''}`} />
              </button>
            )}
          </div>

          {/* Center: Shuffle, Prev, Play/Pause, Next, Repeat & Progress */}
          <div className="flex flex-col items-center gap-1.5 sm:flex-1 sm:max-w-lg">
            <div className="flex items-center gap-2 sm:gap-3.5">
              <button
                type="button"
                onClick={toggleShuffle}
                title={isShuffle ? 'Tắt phát ngẫu nhiên' : 'Phát ngẫu nhiên'}
                aria-label="Phát ngẫu nhiên"
                className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-300 ${
                  isShuffle
                    ? 'neu-inset-sm text-[#6D28D9]'
                    : 'neu-btn text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={skipPrev}
                className="neu-btn flex h-9 w-9 items-center justify-center rounded-full text-[#2D1B3D] hover:text-[#6D28D9]"
                aria-label="Bài trước"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="neu-btn-primary flex h-10 w-10 items-center justify-center rounded-full text-white"
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát nhạc'}
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4 fill-white ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={skipNext}
                className="neu-btn flex h-9 w-9 items-center justify-center rounded-full text-[#2D1B3D] hover:text-[#6D28D9]"
                aria-label="Bài tiếp theo"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={cycleRepeatMode}
                title={repeatLabel}
                aria-label={repeatLabel}
                className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-xl transition-all duration-300 ${
                  repeatMode !== 'off'
                    ? 'neu-inset-sm text-[#6D28D9]'
                    : 'neu-btn text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-3.5 w-3.5" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="hidden sm:flex w-full items-center gap-2.5">
              <span className="w-9 text-right font-mono text-[11px] text-[#645378] tabular-nums">
                {formatDuration(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={safeDuration}
                value={Math.min(currentTime, safeDuration)}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Tiến độ phát bài hát"
                className="h-2 flex-1 cursor-pointer appearance-none rounded-full neu-inset-sm accent-[#8B5CF6]"
                style={{
                  background: `linear-gradient(to right, #8B5CF6 ${progressPct}%, #E8DAF0 ${progressPct}%)`,
                }}
              />
              <span className="w-9 font-mono text-[11px] text-[#645378] tabular-nums">
                {formatDuration(safeDuration)}
              </span>
            </div>
          </div>

          {/* Right: Volume, Radio, Queue & Embed Stage Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden lg:flex items-center gap-2 rounded-2xl px-2.5 py-1.5 neu-inset-sm">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-6 w-6 items-center justify-center text-[#645378] hover:text-[#6D28D9]"
                aria-label={isMuted ? 'Bật âm thanh' : 'Tắt tiếng'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Điều chỉnh âm lượng"
                className="h-1.5 w-20 cursor-pointer appearance-none rounded-full accent-[#8B5CF6]"
                style={{
                  background: `linear-gradient(to right, #8B5CF6 ${volumePct}%, #E8DAF0 ${volumePct}%)`,
                }}
              />
            </div>

            {hasExternalEmbed && (
              <button
                type="button"
                onClick={() => setIsEmbedStageOpen(!isEmbedStageOpen)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                  isEmbedStageOpen
                    ? 'neu-inset text-[#6D28D9]'
                    : 'neu-btn text-[#2D1B3D] hover:text-[#6D28D9]'
                }`}
                title="Mở hoặc thu gọn cửa sổ phát video"
              >
                <MonitorPlay className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Video</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAutoRadio(!autoRadio)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                autoRadio
                  ? 'neu-inset text-[#6D28D9]'
                  : 'neu-btn text-[#645378] hover:text-[#2D1B3D]'
              }`}
              title="Bật hoặc tắt Radio tự động phát bài tiếp theo hợp gu"
            >
              <Radio className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Radio</span>
            </button>

            <button
              type="button"
              onClick={() => setIsQueueOpen(!isQueueOpen)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-2xl px-3 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                isQueueOpen
                  ? 'neu-inset text-[#6D28D9]'
                  : 'neu-btn text-[#2D1B3D] hover:text-[#6D28D9]'
              }`}
              aria-label="Mở hàng đợi phát nhạc"
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">{queue.length}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
