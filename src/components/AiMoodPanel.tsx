import React, { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { AiRecommendationResult, Song } from '../types';
import { askAiMoodRecommendation } from '../services/api';
import { usePlayer } from '../context/PlayerContext';
import { CoverArt } from './CoverArt';

interface AiMoodPanelProps {
  songs: Song[];
  onSelectSong: (song: Song) => void;
}

const MOOD_PRESETS = [
  'Đêm mưa ngồi ôn bài một mình, muốn nghe nhạc chậm và nhẹ nhàng',
  'Chiều thứ sáu tan học, muốn nghe nhạc tươi vui cùng hội bạn',
  'Đang nhớ về một kỷ niệm cũ, cần giai điệu tự sự sâu lắng',
  'Cần năng lượng mạnh mẽ từ underground và indie rock để đi dạo đêm',
];

export const AiMoodPanel: React.FC<AiMoodPanelProps> = ({ songs, onSelectSong }) => {
  const { playSong } = usePlayer();
  const [moodPrompt, setMoodPrompt] = useState('');
  const [preferredGenre, setPreferredGenre] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiRecommendationResult | null>(null);

  const runRecommendation = async (customPrompt?: string) => {
    const query = (customPrompt ?? moodPrompt).trim();
    if (!query) return;
    if (customPrompt) setMoodPrompt(customPrompt);
    setError(null);
    setLoading(true);
    try {
      const res = await askAiMoodRecommendation({
        moodPrompt: query,
        preferredGenre: preferredGenre || undefined,
        songs,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lấy gợi ý lúc này.');
    } finally {
      setLoading(false);
    }
  };

  const matchedItems = (result?.recommendedSongs || [])
    .map((rec) => ({
      rec,
      song: songs.find((s) => s.id === rec.songId),
    }))
    .filter((item): item is { rec: { songId: string; reason: string }; song: Song } =>
      Boolean(item.song)
    );

  return (
    <section
      id="ai-mood-dj"
      className="rounded-[32px] p-6 sm:p-10 neu-extruded"
    >
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <div className="lg:w-1/2">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#6D28D9]">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-inset-deep">
              <Sparkles className="h-4 w-4 text-[#8B5CF6]" />
            </span>
            <span>Trình gợi ý âm nhạc theo tâm trạng</span>
          </div>
          <h2 className="mt-3 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Kể cho MUSE nghe cảm xúc của bạn lúc này
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#645378]">
            Mô tả tâm trạng, thời tiết hoặc hoạt động hiện tại — hệ thống sẽ chọn ra danh sách bài hát Việt độc lập phù hợp nhất từ kho nhạc.
          </p>

          <div className="mt-5 flex flex-wrap gap-2.5">
            {MOOD_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => runRecommendation(preset)}
                className="neu-btn rounded-2xl px-3.5 py-2 text-left text-xs font-medium text-[#2D1B3D] hover:text-[#6D28D9]"
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runRecommendation();
            }}
            className="mt-5 space-y-3.5"
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={moodPrompt}
                onChange={(e) => setMoodPrompt(e.target.value)}
                placeholder="Ví dụ: Tối mưa ở ký túc xá, muốn nghe guitar mộc..."
                className="neu-input h-12 flex-1 rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
              <select
                value={preferredGenre}
                onChange={(e) => setPreferredGenre(e.target.value)}
                aria-label="Thể loại ưu tiên"
                className="neu-input h-12 rounded-2xl px-3.5 text-xs font-medium text-[#2D1B3D]"
              >
                <option value="">Mọi thể loại</option>
                <option value="Indie Pop">Indie Pop</option>
                <option value="Lo-fi / Acoustic">Lo-fi / Acoustic</option>
                <option value="Underground / Rap">Underground / Rap</option>
                <option value="Rock / Alternative">Rock / Alternative</option>
                <option value="Nhạc Sinh Viên">Nhạc Sinh Viên</option>
                <option value="Sáng tác gốc">Sáng tác gốc</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={loading || !moodPrompt.trim()}
              className="neu-btn-primary inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-sm font-bold text-white disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Đang chọn nhạc hợp tâm trạng...' : 'Gợi ý nhạc ngay'}
            </button>
          </form>

          {error && (
            <p className="mt-3 rounded-2xl px-4 py-3 text-xs font-semibold text-rose-700 neu-inset">
              {error}
            </p>
          )}
        </div>

        {/* Right: Recommendation output */}
        <div className="lg:w-1/2">
          {!result && !loading && (
            <div className="flex h-full min-h-[260px] flex-col justify-center rounded-[32px] p-8 text-center neu-inset-deep">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl neu-extruded-sm animate-float">
                <Sparkles className="h-5 w-5 text-[#8B5CF6]" />
              </div>
              <p className="font-display text-base font-bold text-[#2D1B3D]">
                Danh sách gợi ý sẽ xuất hiện tại đây
              </p>
              <p className="mt-1.5 text-xs text-[#645378]">
                Chọn nhanh một gợi ý bên trái hoặc nhập cảm xúc của riêng bạn để bắt đầu.
              </p>
            </div>
          )}

          {loading && (
            <div className="space-y-3 rounded-[32px] p-6 neu-inset">
              <div className="h-4 w-2/3 animate-pulse rounded-xl bg-[#E3D3EB]" />
              <div className="h-3 w-full animate-pulse rounded-xl bg-[#E3D3EB]" />
              <div className="h-14 w-full animate-pulse rounded-2xl bg-[#E3D3EB]" />
              <div className="h-14 w-full animate-pulse rounded-2xl bg-[#E3D3EB]" />
            </div>
          )}

          {result && !loading && (
            <div className="rounded-[32px] p-6 neu-inset">
              <div className="flex items-start justify-between gap-3 pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#6D28D9]">
                    {result.moodSummary}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#645378]">
                    {result.curatorNote}
                  </p>
                </div>
                {matchedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      playSong(
                        matchedItems[0].song,
                        matchedItems.map((m) => m.song)
                      )
                    }
                    className="neu-btn-primary inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-white whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5 fill-white" />
                    Phát tất cả
                  </button>
                )}
              </div>

              <div className="neu-divider mb-3.5" />

              <div className="space-y-3">
                {matchedItems.map(({ song, rec }) => (
                  <div
                    key={song.id}
                    className="flex items-center gap-3 rounded-2xl p-3 neu-extruded-sm neu-extruded-hover"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        playSong(
                          song,
                          matchedItems.map((m) => m.song)
                        )
                      }
                      className="h-12 w-12 shrink-0 overflow-hidden rounded-xl p-0.5 neu-inset-sm"
                      aria-label={`Phát ${song.title}`}
                    >
                      <CoverArt
                        src={song.coverUrl}
                        alt={song.title}
                        title={song.title}
                        size="sm"
                        className="h-full w-full rounded-[10px]"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onSelectSong(song)}
                        className="truncate text-left text-sm font-bold text-[#2D1B3D] hover:text-[#6D28D9]"
                      >
                        {song.title}
                      </button>
                      <p className="truncate text-xs text-[#645378]">
                        {song.artistName} · {song.bpm} BPM
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] font-medium text-[#6D28D9]">
                        {rec.reason}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
