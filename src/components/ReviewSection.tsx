import React, { useMemo, useState } from 'react';
import { MessageSquare, Send, Star, Trash2 } from 'lucide-react';
import type { ReviewItem, User } from '../types';
import { createReview, deleteReview } from '../services/api';

interface ReviewSectionProps {
  mode: 'song' | 'platform';
  targetId: string;
  reviews: ReviewItem[];
  user: User | null;
  onOpenAuth: () => void;
  onReviewCreated: (review: ReviewItem) => void;
  onReviewDeleted: (reviewId: string) => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Chưa hài lòng',
  2: 'Cần cải thiện',
  3: 'Ổn áp',
  4: 'Rất thích',
  5: 'Tuyệt vời',
};

function getRoleLabel(role: User['role']): string {
  if (role === 'admin') return 'Quản trị viên';
  if (role === 'artist') return 'Nghệ sĩ độc lập';
  return 'Thành viên';
}

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ReviewSection: React.FC<ReviewSectionProps> = ({
  mode,
  targetId,
  reviews,
  user,
  onOpenAuth,
  onReviewCreated,
  onReviewDeleted,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sortedReviews = useMemo(
    () =>
      [...reviews].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [reviews]
  );

  const summary = useMemo(() => {
    const count = sortedReviews.length;
    if (count === 0) {
      return { avg: 0, count: 0, countsByStar: [0, 0, 0, 0, 0] };
    }
    const countsByStar = [0, 0, 0, 0, 0];
    let total = 0;
    for (const r of sortedReviews) {
      const clamped = Math.min(5, Math.max(1, Math.round(r.rating)));
      total += clamped;
      countsByStar[clamped - 1] += 1;
    }
    return {
      avg: total / count,
      count,
      countsByStar,
    };
  }, [sortedReviews]);

  const activeStarDisplay = hoverRating ?? rating;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const trimmed = comment.trim();
    if (!trimmed) {
      setError('Vui lòng nhập nội dung bình luận trước khi gửi.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await createReview({
        targetType: mode,
        targetId: mode === 'song' ? targetId : 'muse-platform',
        rating,
        comment: trimmed,
      });
      onReviewCreated(res.review);
      setComment('');
      setRating(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi đánh giá lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    setDeletingId(reviewId);
    setError(null);
    try {
      await deleteReview(reviewId);
      onReviewDeleted(reviewId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bình luận.');
    } finally {
      setDeletingId(null);
    }
  };

  const heading =
    mode === 'platform'
      ? 'Đánh giá & Cảm nhận về MUSE'
      : 'Đánh giá & Bình luận bài hát';

  const subheading =
    mode === 'platform'
      ? 'Chia sẻ trải nghiệm nghe nhạc, góp ý giao diện và động lực cho cộng đồng indie Việt trên MUSE.'
      : 'Để lại số sao yêu thích và lời nhắn gửi đến tác giả của ca khúc này.';

  return (
    <div
      className={
        mode === 'platform'
          ? 'rounded-[32px] p-6 sm:p-10 neu-extruded'
          : 'mt-6 pt-5'
      }
    >
      {mode === 'song' && <div className="neu-divider mb-5" />}

      {/* Header & Summary */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl neu-inset-deep">
              <MessageSquare className="h-4 w-4 text-[#8B5CF6]" />
            </span>
            <h3
              className={`font-display font-extrabold tracking-tight text-[#2D1B3D] ${
                mode === 'platform' ? 'text-2xl' : 'text-base'
              }`}
            >
              {heading}
            </h3>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#645378] sm:text-sm">
            {subheading}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-4 rounded-2xl px-5 py-3.5 neu-inset">
          <div>
            <p className="font-mono text-2xl font-bold text-[#2D1B3D] tabular-nums">
              {summary.count > 0 ? summary.avg.toFixed(1) : '—'}
              <span className="ml-1 text-xs font-normal text-[#645378]">/ 5</span>
            </p>
            <div className="mt-1 flex items-center gap-0.5" aria-label={`Điểm trung bình ${summary.avg.toFixed(1)} trên 5`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-3.5 w-3.5 ${
                    summary.count > 0 && star <= Math.round(summary.avg)
                      ? 'fill-[#F0A6CA] text-[#D96AA7]'
                      : 'text-[#C6B1D6]'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="pl-4 text-xs text-[#645378] shadow-[-1px_0_0_rgba(191,166,204,0.45)]">
            <p className="font-mono text-base font-bold text-[#6D28D9] tabular-nums">
              {summary.count}
            </p>
            <p>lượt đánh giá</p>
          </div>
        </div>
      </div>

      {/* 5-star to 1-star breakdown bar on platform mode */}
      {mode === 'platform' && summary.count > 0 && (
        <div className="mt-6 grid gap-3 rounded-2xl p-4 neu-inset sm:grid-cols-5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.countsByStar[star - 1];
            const pct = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
            return (
              <div key={star} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#2D1B3D]">
                  <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums">
                    {star}
                    <Star className="h-3 w-3 fill-[#F0A6CA] text-[#D96AA7]" />
                  </span>
                  <span className="font-mono text-[11px] text-[#645378] tabular-nums">
                    {count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full neu-inset-sm">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#6D28D9] via-[#8B5CF6] to-[#F0A6CA] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Composer */}
      <div className="mt-6 rounded-2xl p-5 neu-inset">
        {!user ? (
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-[#2D1B3D]">
                Bạn muốn chấm sao và để lại bình luận?
              </p>
              <p className="mt-0.5 text-xs text-[#645378]">
                Đăng nhập tài khoản MUSE để đánh giá và lưu ý kiến của bạn cùng cộng đồng.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="neu-btn-primary inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white whitespace-nowrap"
            >
              Đăng nhập để đánh giá & bình luận
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#2D1B3D]">
                  Đánh giá của {user.displayName}:
                </span>
                <div className="flex items-center gap-1" role="radiogroup" aria-label="Chọn số sao đánh giá">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = star <= activeStarDisplay;
                    return (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        aria-label={`${star} sao`}
                        aria-pressed={rating === star}
                        className="rounded-lg p-0.5 transition-transform duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            active ? 'fill-[#F0A6CA] text-[#D96AA7]' : 'text-[#C6B1D6]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs font-bold text-[#6D28D9]">
                  {activeStarDisplay}/5 · {RATING_LABELS[activeStarDisplay]}
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#645378] tabular-nums">
                {comment.length}/1000
              </span>
            </div>

            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              rows={mode === 'platform' ? 3 : 2}
              placeholder={
                mode === 'platform'
                  ? 'Chia sẻ cảm nhận của bạn về MUSE (giao diện, chất lượng playlist, trải nghiệm nghe nhạc)...'
                  : 'Viết bình luận của bạn về giai điệu, ca từ hoặc cảm xúc khi nghe bài hát này...'
              }
              className="neu-input w-full rounded-2xl px-4 py-3 text-sm text-[#2D1B3D]"
            />

            {error && (
              <p className="text-xs font-semibold text-rose-700">{error}</p>
            )}

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="neu-btn-primary inline-flex h-11 items-center gap-2 rounded-2xl px-5 text-xs font-bold text-white disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Review List */}
      <div className="mt-5 space-y-3.5">
        {sortedReviews.length === 0 ? (
          <p className="rounded-2xl px-4 py-7 text-center text-xs text-[#645378] neu-inset-deep">
            {mode === 'platform'
              ? 'Chưa có đánh giá nào về nền tảng. Hãy là người đầu tiên chia sẻ cảm nhận về MUSE!'
              : 'Chưa có bình luận nào cho bài hát này. Hãy là người đầu tiên chấm sao và bình luận!'}
          </p>
        ) : (
          sortedReviews.map((review) => {
            const canDelete =
              Boolean(user) && (user?.role === 'admin' || user?.id === review.userId);
            return (
              <article
                key={review.id}
                className="rounded-2xl p-5 neu-extruded-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-display text-sm font-bold text-[#2D1B3D]">
                        {review.authorName}
                      </span>
                      <span aria-hidden="true" className="text-[#9582AB]">·</span>
                      <span className="text-xs font-semibold text-[#6D28D9]">
                        {getRoleLabel(review.authorRole)}
                      </span>
                      <span aria-hidden="true" className="text-[#9582AB]">·</span>
                      <span className="font-mono text-[11px] text-[#645378] tabular-nums">
                        {formatReviewDate(review.createdAt)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`h-3.5 w-3.5 ${
                            star <= review.rating
                              ? 'fill-[#F0A6CA] text-[#D96AA7]'
                              : 'text-[#C6B1D6]'
                          }`}
                        />
                      ))}
                      <span className="ml-1 font-mono text-[11px] font-semibold text-[#645378] tabular-nums">
                        {review.rating}/5
                      </span>
                    </div>
                  </div>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(review.id)}
                      disabled={deletingId === review.id}
                      className="neu-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#645378] hover:text-rose-600 disabled:opacity-50"
                      title="Xóa bình luận"
                      aria-label={`Xóa bình luận của ${review.authorName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#2D1B3D]">
                  {review.comment}
                </p>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
