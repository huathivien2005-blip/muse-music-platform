import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileAudio, ImagePlus, Link2, Music2, Upload } from 'lucide-react';
import type { Album, Artist, ContentVisibility, Genre, Mood, Song, User } from '../types';
import { createSong, uploadAudioMp3, uploadCoverImage } from '../services/api';
import { isMuseMediaUrl, resolveMuseMediaUrl } from '../services/mediaCache';
import { parseMusicSourceUrl } from '../utils/embedParser';
import { CoverArt } from './CoverArt';

interface UploadStudioProps {
  user: User | null;
  albums?: Album[];
  onOpenAuth: () => void;
  onSongCreated: (song: Song, createdArtist?: Artist) => void;
}

const GENRES: Genre[] = [
  'Indie Pop',
  'Lo-fi / Acoustic',
  'Underground / Rap',
  'Rock / Alternative',
  'Nhạc Sinh Viên',
  'Sáng tác gốc',
];

const MOODS: Mood[] = [
  'Chill đêm khuya',
  'Thanh xuân rực rỡ',
  'Sâu lắng suy tư',
  'Năng lượng đường phố',
  'Mộc mạc sinh viên',
];

const PRESET_COVERS = [
  { label: 'Đêm mưa Hà Nội', value: '/src/assets/images/playlist_dem_mua_1796132620238.jpg' },
  { label: 'Góc ký túc & guitar', value: '/src/assets/images/playlist_thanh_xuan_1796132653479.jpg' },
  { label: 'Phòng thu Underground', value: '/src/assets/images/playlist_underground_saigon_1796132706790.jpg' },
  { label: 'Sổ tay sáng tác', value: '/src/assets/images/playlist_goc_sang_tac_1796132707042.jpg' },
  { label: 'Sân khấu Indie', value: '/src/assets/images/hero_indie_stage_1796132653221.jpg' },
  { label: 'Đĩa than Tím Khói', value: 'svg-preset:rose' },
  { label: 'Đĩa than Hồng Phấn', value: 'svg-preset:berry' },
];

export const UploadStudio: React.FC<UploadStudioProps> = ({
  user,
  albums = [],
  onOpenAuth,
  onSongCreated,
}) => {
  const [title, setTitle] = useState('');
  const [artistName, setArtistName] = useState(
    user && user.role !== 'admin' ? user.displayName : ''
  );
  const [albumId, setAlbumId] = useState('');
  const [sourceMode, setSourceMode] = useState<'link' | 'mp3_file'>('mp3_file');
  const [sourceUrl, setSourceUrl] = useState('');
  const [embedUrl, setEmbedUrl] = useState('');
  const [uploadedMp3Name, setUploadedMp3Name] = useState<string | null>(null);
  const [uploadedMp3Duration, setUploadedMp3Duration] = useState<number | undefined>(undefined);
  const [coverUrl, setCoverUrl] = useState(PRESET_COVERS[3].value);
  const [genre, setGenre] = useState<Genre>('Indie Pop');
  const [mood, setMood] = useState<Mood>('Chill đêm khuya');
  const [bpm, setBpm] = useState('');
  const [visibility, setVisibility] = useState<ContentVisibility>('public');
  const [description, setDescription] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [isOriginalGroupWork, setIsOriginalGroupWork] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [previewMp3Src, setPreviewMp3Src] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const songFileInputRef = useRef<HTMLInputElement | null>(null);
  const mp3FileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (user && user.role !== 'admin' && !artistName) {
      setArtistName(user.displayName);
    }
  }, [user?.id, user?.displayName]);

  useEffect(() => {
    if (!sourceUrl) {
      setPreviewMp3Src('');
      return;
    }
    if (isMuseMediaUrl(sourceUrl)) {
      let cancelled = false;
      void resolveMuseMediaUrl(sourceUrl).then((url) => {
        if (!cancelled) setPreviewMp3Src(url);
      });
      return () => {
        cancelled = true;
      };
    }
    if (sourceUrl.startsWith('/api/uploads/audio/')) {
      setPreviewMp3Src(sourceUrl);
      return;
    }
    setPreviewMp3Src('');
  }, [sourceUrl]);

  const detectedPreview = useMemo(
    () => parseMusicSourceUrl(sourceUrl, embedUrl),
    [sourceUrl, embedUrl]
  );

  const handleCoverFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setUploadingCover(true);
    try {
      const { url } = await uploadCoverImage(file);
      setCoverUrl(url);
      setFeedback({ type: 'ok', text: 'Đã tải ảnh bìa bài hát lên thành công.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể tải ảnh bìa lên.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleMp3FileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setUploadingAudio(true);
    try {
      const { url, durationSec } = await uploadAudioMp3(file);
      setSourceUrl(url);
      setEmbedUrl(url);
      setUploadedMp3Name(file.name);
      setUploadedMp3Duration(durationSec);
      setFeedback({
        type: 'ok',
        text: `Đã lưu tệp MP3 "${file.name}" vào hệ thống lưu trữ lâu dài.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể tải tệp MP3 lên.',
      });
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleSourceUrlChange = (val: string) => {
    setSourceUrl(val);
    const parsed = parseMusicSourceUrl(val);
    if (parsed.embedUrl) {
      setEmbedUrl(parsed.embedUrl);
    }
  };

  const handleSongSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!sourceUrl.trim()) {
      setFeedback({
        type: 'err',
        text:
          sourceMode === 'mp3_file'
            ? 'Vui lòng chọn tệp MP3 hợp lệ từ thiết bị.'
            : 'Vui lòng điền liên kết SoundCloud hoặc YouTube Audio thực tế.',
      });
      return;
    }

    const selectedAlbum = albums.find((a) => a.id === albumId);
    const parsedBpm = bpm.trim() ? Number(bpm) : undefined;

    setSubmitting(true);
    try {
      const { song, artist } = await createSong({
        title,
        artistName: artistName || user?.displayName || 'Nghệ sĩ độc lập',
        albumId: selectedAlbum?.id,
        albumName: selectedAlbum?.title,
        sourceUrl,
        embedUrl,
        coverUrl,
        genre,
        mood,
        ...(parsedBpm && Number.isFinite(parsedBpm) ? { bpm: parsedBpm } : {}),
        durationSec: sourceMode === 'mp3_file' ? uploadedMp3Duration : undefined,
        description,
        lyrics,
        isOriginalGroupWork,
        visibility: user?.role === 'admin' ? visibility : 'public',
      });
      onSongCreated(song, artist);
      setTitle('');
      setAlbumId('');
      setSourceUrl('');
      setEmbedUrl('');
      setUploadedMp3Name(null);
      setUploadedMp3Duration(undefined);
      setBpm('');
      setDescription('');
      setLyrics('');
      setIsOriginalGroupWork(false);
      setFeedback({
        type: 'ok',
        text:
          song.approvalStatus === 'pending'
            ? `Đã gửi bài hát "${song.title}". Bài hát đang ở trạng thái Chờ Admin phê duyệt trước khi công khai.`
            : `Đã lưu bài hát "${song.title}" lên MUSE (${song.visibility === 'private' ? 'Riêng tư' : 'Công khai'}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể tải bài hát lên.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <section className="mx-auto max-w-2xl rounded-[32px] p-10 text-center neu-extruded">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl neu-inset-deep animate-float">
          <Music2 className="h-8 w-8 text-[#8B5CF6]" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-[#2D1B3D]">
          Đăng bài hát mới lên MUSE
        </h2>
        <p className="mt-2 text-sm text-[#645378]">
          Đăng nhập tài khoản để tải tệp MP3 hoặc đường dẫn nhạc hợp lệ lên hệ thống.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="neu-btn-primary mt-6 h-12 rounded-2xl px-7 text-sm font-bold text-white"
        >
          Đăng nhập ngay
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-[32px] p-6 sm:p-8 neu-extruded">
      <div className="pb-4">
        <h2 className="font-display text-xl font-extrabold tracking-tight text-[#2D1B3D]">
          Tải bài hát mới lên MUSE
        </h2>
        <p className="mt-1 text-xs text-[#645378]">
          {user.role === 'admin'
            ? 'Ưu tiên tệp MP3 lưu trữ lâu dài hoặc link YouTube / SoundCloud hợp lệ. Tài khoản Quản trị viên được công khai ngay.'
            : 'Bài hát do Nghệ sĩ hoặc Thành viên tải lên sẽ ở trạng thái Chờ duyệt cho đến khi Quản trị viên phê duyệt công khai.'}
        </p>
      </div>
      <div className="neu-divider" />

      {feedback && (
        <div
          className={`mt-4 rounded-2xl px-4 py-3 text-xs font-semibold neu-inset ${
            feedback.type === 'ok' ? 'text-[#6D28D9]' : 'text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSongSubmit} className="mt-6 grid gap-5 md:grid-cols-2">
        <div>
          <label htmlFor="song-title" className="block text-xs font-semibold text-[#2D1B3D]">
            Tên bài hát *
          </label>
          <input
            id="song-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Đêm Ký Túc Xá"
            className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
          />
        </div>

        <div>
          <label htmlFor="song-artist" className="block text-xs font-semibold text-[#2D1B3D]">
            Tên nghệ sĩ *
          </label>
          <input
            id="song-artist"
            type="text"
            required
            value={artistName}
            onChange={(e) => setArtistName(e.target.value)}
            placeholder="Tên nghệ sĩ hoặc ban nhạc"
            className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
          />
        </div>

        <div>
          <label htmlFor="song-album" className="block text-xs font-semibold text-[#2D1B3D]">
            Album (nếu có)
          </label>
          <select
            id="song-album"
            value={albumId}
            onChange={(e) => setAlbumId(e.target.value)}
            className="neu-input mt-2 h-11 w-full rounded-2xl px-3 text-xs font-medium text-[#2D1B3D]"
          >
            <option value="">Đĩa đơn (Không thuộc album)</option>
            {albums.map((al) => (
              <option key={al.id} value={al.id}>
                {al.title} — {al.artistName}
              </option>
            ))}
          </select>
        </div>

        {user.role === 'admin' && (
          <div>
            <label htmlFor="song-visibility" className="block text-xs font-semibold text-[#2D1B3D]">
              Trạng thái hiển thị
            </label>
            <select
              id="song-visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as ContentVisibility)}
              className="neu-input mt-2 h-11 w-full rounded-2xl px-3 text-xs font-medium text-[#2D1B3D]"
            >
              <option value="public">Công khai</option>
              <option value="private">Riêng tư</option>
            </select>
          </div>
        )}

        <div className="md:col-span-2 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="block text-xs font-semibold text-[#2D1B3D]">
              Nguồn phát âm thanh (Ưu tiên tệp MP3) *
            </span>
            <div className="inline-flex gap-1.5 rounded-2xl p-1.5 neu-inset">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('mp3_file');
                  if (
                    !sourceUrl.startsWith('/api/uploads/audio/') &&
                    !isMuseMediaUrl(sourceUrl) &&
                    !/\.mp3(\?.*)?$/i.test(sourceUrl)
                  ) {
                    setSourceUrl('');
                    setEmbedUrl('');
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                  sourceMode === 'mp3_file'
                    ? 'neu-extruded-sm text-[#6D28D9]'
                    : 'text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                <FileAudio className="h-3.5 w-3.5" />
                Tải tệp MP3
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('link');
                  if (sourceUrl.startsWith('/api/uploads/audio/') || isMuseMediaUrl(sourceUrl)) {
                    setSourceUrl('');
                    setEmbedUrl('');
                    setUploadedMp3Name(null);
                    setUploadedMp3Duration(undefined);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-300 whitespace-nowrap ${
                  sourceMode === 'link'
                    ? 'neu-extruded-sm text-[#6D28D9]'
                    : 'text-[#645378] hover:text-[#2D1B3D]'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Đường dẫn nhúng hợp lệ
              </button>
            </div>
          </div>

          {sourceMode === 'mp3_file' ? (
            <div className="rounded-3xl p-5 space-y-3.5 neu-inset">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#2D1B3D]">
                    Chọn tệp âm thanh MP3 từ thiết bị
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#645378]">
                    Lưu trữ vĩnh viễn trên hệ thống MUSE (không dùng dữ liệu tạm trình duyệt).
                  </p>
                </div>
                <input
                  ref={mp3FileInputRef}
                  type="file"
                  accept=".mp3,audio/mpeg"
                  onChange={(e) => void handleMp3FileSelect(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingAudio}
                  onClick={() => mp3FileInputRef.current?.click()}
                  className="neu-btn inline-flex h-11 items-center gap-2 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] disabled:opacity-60 whitespace-nowrap"
                >
                  <FileAudio className="h-4 w-4" />
                  {uploadingAudio
                    ? 'Đang tải tệp MP3...'
                    : uploadedMp3Name
                      ? 'Đổi tệp MP3 khác'
                      : 'Chọn tệp MP3'}
                </button>
              </div>

              {sourceUrl && (sourceUrl.startsWith('/api/uploads/audio/') || isMuseMediaUrl(sourceUrl)) && (
                <div className="rounded-2xl p-4 space-y-2 neu-extruded-sm">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#2D1B3D] truncate">
                      {uploadedMp3Name || 'Tệp MP3 đã tải lên'}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#6D28D9] shrink-0">
                      Sẵn sàng phát MP3
                    </span>
                  </div>
                  {previewMp3Src && (
                    <audio controls preload="metadata" src={previewMp3Src} className="w-full h-9" />
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="song-source" className="block text-xs font-semibold text-[#2D1B3D]">
                  Link SoundCloud hoặc YouTube Audio *
                </label>
                <input
                  id="song-source"
                  type="url"
                  required
                  value={sourceUrl}
                  onChange={(e) => handleSourceUrlChange(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... hoặc https://soundcloud.com/..."
                  className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
                />
              </div>
              <div>
                <label htmlFor="song-embed" className="block text-xs font-semibold text-[#2D1B3D]">
                  Đường dẫn nhúng embed
                </label>
                <input
                  id="song-embed"
                  type="text"
                  value={embedUrl}
                  onChange={(e) => setEmbedUrl(e.target.value)}
                  placeholder="Tự động nhận diện từ link nguồn"
                  className="neu-input mt-2 h-11 w-full rounded-2xl px-4 text-sm text-[#2D1B3D]"
                />
                {sourceUrl && detectedPreview.embedUrl && (
                  <p className="mt-1.5 text-[11px] font-bold text-[#6D28D9]">
                    Nhận diện: {detectedPreview.sourceType.toUpperCase()}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="song-cover" className="block text-xs font-semibold text-[#2D1B3D]">
            Ảnh bìa bài hát
          </label>
          <div className="mt-2 flex items-start gap-3.5">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl p-1 neu-inset-sm">
              <CoverArt
                src={coverUrl}
                alt="Xem trước ảnh bìa"
                title={title || 'MUSE'}
                size="sm"
                className="h-full w-full rounded-xl"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex gap-2.5">
                <input
                  id="song-cover"
                  type="text"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  className="neu-input h-11 min-w-0 flex-1 rounded-2xl px-3.5 text-sm text-[#2D1B3D]"
                />
                <input
                  ref={songFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleCoverFileSelect(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => songFileInputRef.current?.click()}
                  className="neu-btn inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl px-4 text-xs font-bold text-[#6D28D9] disabled:opacity-60 whitespace-nowrap"
                >
                  <ImagePlus className="h-4 w-4" />
                  {uploadingCover ? 'Đang tải...' : 'Chọn ảnh'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESET_COVERS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setCoverUrl(preset.value)}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-all duration-300 ${
                      coverUrl === preset.value
                        ? 'neu-inset text-[#6D28D9]'
                        : 'neu-btn text-[#645378]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="song-genre" className="block text-xs font-semibold text-[#2D1B3D]">
              Thể loại
            </label>
            <select
              id="song-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value as Genre)}
              className="neu-input mt-2 h-11 w-full rounded-2xl px-3 text-xs font-medium text-[#2D1B3D]"
            >
              {GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="song-mood" className="block text-xs font-semibold text-[#2D1B3D]">
              Tâm trạng
            </label>
            <select
              id="song-mood"
              value={mood}
              onChange={(e) => setMood(e.target.value as Mood)}
              className="neu-input mt-2 h-11 w-full rounded-2xl px-3 text-xs font-medium text-[#2D1B3D]"
            >
              {MOODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="song-bpm" className="block text-xs font-semibold text-[#2D1B3D]">
              BPM (nếu có)
            </label>
            <input
              id="song-bpm"
              type="number"
              min={45}
              max={220}
              placeholder="Ví dụ: 92"
              value={bpm}
              onChange={(e) => setBpm(e.target.value)}
              className="neu-input mt-2 h-11 w-full rounded-2xl px-3 font-mono text-sm text-[#2D1B3D]"
            />
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#2D1B3D]">
            <input
              type="checkbox"
              checked={isOriginalGroupWork}
              onChange={(e) => setIsOriginalGroupWork(e.target.checked)}
              className="h-4 w-4 rounded accent-[#8B5CF6]"
            />
            <span>Đây là tác phẩm sáng tác gốc hoặc bản thu nhóm thành viên MUSE</span>
          </label>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="song-desc" className="block text-xs font-semibold text-[#2D1B3D]">
            Mô tả bài hát *
          </label>
          <textarea
            id="song-desc"
            required
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Giới thiệu ca khúc, câu chuyện thu âm hoặc thông điệp..."
            className="neu-input mt-2 w-full rounded-2xl p-4 text-sm text-[#2D1B3D]"
          />
        </div>

        <div className="md:col-span-2">
          <label htmlFor="song-lyrics" className="block text-xs font-semibold text-[#2D1B3D]">
            Lời bài hát (nếu có quyền sử dụng)
          </label>
          <textarea
            id="song-lyrics"
            rows={4}
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            placeholder="Nhập lời bài hát theo từng dòng để hiển thị khi người nghe xem chi tiết..."
            className="neu-input mt-2 w-full rounded-2xl p-4 text-sm text-[#2D1B3D]"
          />
        </div>

        <div className="md:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="neu-btn-primary inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-sm font-bold text-white disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            {submitting
              ? 'Đang tải và lưu...'
              : user.role === 'admin'
                ? 'Đăng bài hát lên kho MUSE'
                : 'Gửi bài hát chờ Admin duyệt'}
          </button>
        </div>
      </form>
    </section>
  );
};
