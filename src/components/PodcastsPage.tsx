import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, FileAudio, ImagePlus, Link2, Mic, Play, Plus, Search, X } from 'lucide-react';
import type { Podcast, PodcastCategory, User } from '../types';
import { createPodcast, uploadAudioMp3, uploadCoverImage } from '../services/api';
import { formatDuration, hasPlayableSource } from '../utils/embedParser';
import { matchesSearchQuery } from '../utils/searchUtils';
import { CoverArt } from './CoverArt';
import { usePlayer } from '../context/PlayerContext';

interface PodcastsPageProps {
  podcasts: Podcast[];
  user: User | null;
  onOpenAuth: () => void;
  onPodcastCreated: (podcast: Podcast) => void;
  onToast: (msg: string) => void;
}

export const PodcastsPage: React.FC<PodcastsPageProps> = ({
  podcasts,
  user,
  onOpenAuth,
  onPodcastCreated,
  onToast,
}) => {
  const { playPodcast } = usePlayer();
  const [categoryFilter, setCategoryFilter] = useState<'all' | PodcastCategory>('all');
  const [query, setQuery] = useState('');
  const [showUpload, setShowUpload] = useState(false);

  // Upload form
  const [title, setTitle] = useState('');
  const [hostName, setHostName] = useState(user?.displayName || '');
  const [category, setCategory] = useState<PodcastCategory>('Podcast');
  const [topic, setTopic] = useState('Âm nhạc độc lập');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('/src/assets/images/podcast_studio_mic_1796738628202.jpg');
  const [sourceUrl, setSourceUrl] = useState('');
  const [durationSec, setDurationSec] = useState<number | undefined>(undefined);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const mp3InputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return podcasts.filter((pod) => {
      if (categoryFilter !== 'all' && pod.category !== categoryFilter) return false;
      return matchesSearchQuery(query, [pod.title, pod.hostName, pod.topic, pod.description]);
    });
  }, [podcasts, categoryFilter, query]);

  const handleUploadMp3 = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAudio(true);
    try {
      const { url, durationSec: dur } = await uploadAudioMp3(file);
      setSourceUrl(url);
      if (dur) setDurationSec(dur);
      onToast(`Đã tải lên tệp MP3 "${file.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải tệp MP3.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    try {
      const { url } = await uploadCoverImage(file);
      setCoverUrl(url);
      onToast('Đã tải ảnh bìa.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể tải ảnh bìa.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!sourceUrl.trim()) {
      onToast('Vui lòng tải tệp MP3 hoặc gắn liên kết âm thanh thực tế.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createPodcast({
        title,
        hostName: hostName || user.displayName,
        category,
        topic,
        description,
        coverUrl,
        sourceUrl,
        durationSec,
      });
      onPodcastCreated(created);
      setShowUpload(false);
      setTitle('');
      setDescription('');
      setSourceUrl('');
      onToast(
        user.role === 'admin'
          ? `Đã đăng ${created.category} "${created.title}" công khai.`
          : `Đã gửi "${created.title}". Tập phát đang chờ Quản trị viên phê duyệt.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể đăng tập phát.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 pb-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#2D1B3D]">
            Podcast & Sách nói
          </h1>
          <p className="mt-1 text-sm text-[#645378]">
            Những cuộc trò chuyện hậu trường phòng thu, tản văn âm nhạc và sách nói chọn lọc dành cho tâm hồn trẻ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#645378]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tập podcast, sách nói..."
              className="neu-input h-11 w-full rounded-2xl pr-4 pl-11 text-xs text-[#2D1B3D]"
            />
          </div>
          <button
            type="button"
            onClick={() => (user ? setShowUpload((v) => !v) : onOpenAuth())}
            className="neu-btn-primary inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-white whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {user ? 'Đăng tập mới' : 'Đăng nhập đăng tập'}
          </button>
        </div>
      </div>

      <div className="inline-flex gap-1.5 rounded-2xl p-1.5 neu-inset">
        {[
          { id: 'all', label: 'Tất cả' },
          { id: 'Podcast', label: 'Podcast' },
          { id: 'Sách nói', label: 'Sách nói' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategoryFilter(tab.id as 'all' | PodcastCategory)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all duration-300 ${
              categoryFilter === tab.id
                ? 'neu-extruded-sm text-[#6D28D9]'
                : 'text-[#645378] hover:text-[#2D1B3D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {showUpload && user && (
        <section className="rounded-[32px] p-6 sm:p-8 neu-extruded">
          <div className="flex items-center justify-between pb-4">
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#2D1B3D]">
                Đăng tải Podcast hoặc Sách nói mới
              </h2>
              {user.role !== 'admin' && (
                <p className="mt-0.5 text-xs text-[#6D28D9]">
                  Tập mới sẽ ở trạng thái Chờ duyệt để Quản trị viên kiểm tra trước khi công khai.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="neu-btn flex h-9 w-9 items-center justify-center rounded-xl text-[#645378]"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Tiêu đề tập *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">
                Người dẫn / Tác giả *
              </label>
              <input
                type="text"
                required
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Phân loại</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PodcastCategory)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-3.5 text-xs font-semibold text-[#2D1B3D]"
              >
                <option value="Podcast">Podcast</option>
                <option value="Sách nói">Sách nói</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2D1B3D]">Chủ đề</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="neu-input mt-1.5 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
              />
            </div>

            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-[#2D1B3D]">
                Nguồn âm thanh thực tế (MP3 hoặc YouTube/SoundCloud) *
              </label>
              <div className="flex flex-wrap gap-2.5">
                <div className="neu-input flex flex-1 min-w-[220px] items-center gap-2 rounded-2xl px-3.5">
                  <Link2 className="h-4 w-4 text-[#8B5CF6]" />
                  <input
                    type="text"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="Dán link YouTube / SoundCloud hoặc tải tệp MP3 bên cạnh"
                    className="h-11 flex-1 bg-transparent text-xs text-[#2D1B3D] focus:outline-none"
                  />
                </div>
                <input
                  ref={mp3InputRef}
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={(e) => void handleUploadMp3(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingAudio}
                  onClick={() => mp3InputRef.current?.click()}
                  className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
                >
                  <FileAudio className="h-4 w-4" />
                  {uploadingAudio ? 'Đang tải MP3...' : 'Tải tệp MP3'}
                </button>
              </div>
            </div>

            <div className="md:col-span-2 flex items-center gap-3">
              <CoverArt
                src={coverUrl}
                alt="Ảnh bìa"
                title={title || 'Podcast'}
                size="sm"
                className="h-12 w-12 shrink-0 rounded-xl"
              />
              <input
                type="text"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                className="neu-input h-11 flex-1 rounded-2xl px-3.5 text-xs text-[#2D1B3D]"
              />
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUploadCover(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="neu-btn inline-flex h-11 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9]"
              >
                <ImagePlus className="h-4 w-4" />
                Ảnh bìa
              </button>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#2D1B3D]">Nội dung / Mô tả *</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="neu-input mt-1.5 w-full rounded-2xl p-3.5 text-sm text-[#2D1B3D]"
              />
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="neu-btn-primary h-11 rounded-2xl px-6 text-xs font-bold text-white"
              >
                {submitting ? 'Đang gửi...' : 'Đăng tập phát'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="neu-divider" />

      {filtered.length === 0 ? (
        <div className="rounded-[32px] p-12 text-center neu-inset-deep">
          <Mic className="mx-auto h-10 w-10 text-[#8B5CF6]" />
          <p className="mt-3 font-display text-base font-bold text-[#2D1B3D]">
            Chưa có tập Podcast hoặc Sách nói phù hợp
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {filtered.map((pod) => {
            const playable = hasPlayableSource(pod);
            return (
              <article
                key={pod.id}
                className="flex flex-col justify-between rounded-[32px] p-6 neu-extruded neu-extruded-hover"
              >
                <div className="flex items-start gap-4">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl p-1 neu-inset-sm">
                    <CoverArt
                      src={pod.coverUrl}
                      alt={pod.title}
                      title={pod.title}
                      size="sm"
                      className="h-full w-full rounded-xl"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-[#6D28D9]">
                      {pod.category === 'Sách nói' ? (
                        <BookOpen className="h-3.5 w-3.5" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {pod.category} · {pod.topic}
                      </span>
                      {pod.approvalStatus === 'pending' && (
                        <span className="text-[#D96AA7]">· Chờ duyệt</span>
                      )}
                    </div>
                    <h2 className="mt-1 font-display text-lg font-extrabold leading-snug text-[#2D1B3D]">
                      {pod.title}
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-[#645378]">
                      {pod.hostName} · {formatDuration(pod.durationSec)} ·{' '}
                      {pod.plays.toLocaleString('vi-VN')} lượt nghe
                    </p>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#645378]">
                      {pod.description}
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="neu-divider mb-3.5" />
                  <div className="flex items-center justify-between gap-3">
                    {playable ? (
                      <button
                        type="button"
                        onClick={() => playPodcast(pod, filtered)}
                        className="neu-btn-primary inline-flex h-10 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-white"
                      >
                        <Play className="h-3.5 w-3.5 fill-white" />
                        Nghe ngay
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-[#645378]">
                        Chưa có nguồn âm thanh thực tế
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
