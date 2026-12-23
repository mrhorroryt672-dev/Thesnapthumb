import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Star } from 'lucide-react';
import type { SiteReviewRow, SiteReviewsSummary } from '../types';

interface ReviewsSectionProps {
  defaultName?: string;
}

const FEATURE_OPTIONS = [
  'Thumbnail Downloader',
  'SnapThumb Bot',
  'Bulk Downloader',
  'Image & Text to PDF',
  'File to ZIP',
  'Compressor / <2 MB',
  'Width × Height Resizer',
  'Safe-Zone Preview',
  'Hidden Tags & Discover',
  'Overall Website',
];

function formatReviewDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

function StarDisplay({ rating }: { rating: number }) {
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`h-3.5 w-3.5 ${
            n <= rating ? 'fill-amber-400 text-amber-400' : 'text-[var(--muted)]/40'
          }`}
        />
      ))}
    </div>
  );
}

export function ReviewsSection({ defaultName = '' }: ReviewsSectionProps) {
  const [reviews, setReviews] = useState<SiteReviewRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [averageRating, setAverageRating] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reviewerName, setReviewerName] = useState(defaultName);
  const [roleOrFeature, setRoleOrFeature] = useState('Overall Website');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const hasPrefilledName = useRef(Boolean(defaultName));

  useEffect(() => {
    if (defaultName && !hasPrefilledName.current) {
      hasPrefilledName.current = true;
      setReviewerName((prev) => prev || defaultName);
    }
  }, [defaultName]);

  const fetchReviews = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/reviews');
      const data = (await res.json()) as SiteReviewsSummary & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load reviews.');
      setReviews(Array.isArray(data.items) ? data.items : []);
      setTotalCount(Number(data.totalCount ?? 0));
      setAverageRating(Number(data.averageRating ?? 0));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load visitor reviews right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReviews();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    const cleanName = reviewerName.trim();
    const cleanComment = comment.trim();
    if (cleanName.length < 2) {
      setSubmitError('Please enter your name (at least 2 characters).');
      return;
    }
    if (cleanComment.length < 5) {
      setSubmitError('Please write a short review (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewerName: cleanName,
          roleOrFeature,
          rating,
          comment: cleanComment,
        }),
      });
      const data = (await res.json()) as { item?: SiteReviewRow; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to publish your review.');
      setComment('');
      setRating(5);
      setSubmitSuccess('Thank you! Your review is now live for everyone to see.');
      await fetchReviews();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not post review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="reviews" className="snap-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text)] inline-flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[var(--accent2)]" />
            Creator Reviews &amp; Feedback
          </h2>
          <p className="text-xs sm:text-sm text-[var(--muted)]">
            Share your experience with SnapThumb — all posted reviews are visible to every visitor.
          </p>
        </div>

        <div className="snap-card-inner px-3.5 py-2 flex items-center gap-2.5 shrink-0">
          <span className="font-display text-xl font-bold text-[var(--text)] tabular-nums">
            {totalCount > 0 ? averageRating.toFixed(1) : '—'}
          </span>
          <div className="leading-tight">
            <StarDisplay rating={totalCount > 0 ? Math.round(averageRating) : 0} />
            <div className="text-[11px] font-semibold text-[var(--muted)] tabular-nums">
              {totalCount === 1 ? '1 review' : `${totalCount} reviews`}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Write a Review Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 snap-card-inner p-4 space-y-3.5"
        >
          <div className="text-sm font-bold text-[var(--text)]">Write a review</div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[var(--muted)]">Your rating</span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= (hoverRating || rating);
                return (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--line)] bg-[var(--bg-elevated)] hover:border-amber-400/50 transition-colors cursor-pointer"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        active ? 'fill-amber-400 text-amber-400' : 'text-[var(--muted)]'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-xs font-mono font-semibold text-[var(--text-secondary)]">
                {rating}/5
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="review-name" className="text-xs font-semibold text-[var(--muted)]">
              Your name
            </label>
            <input
              id="review-name"
              type="text"
              maxLength={60}
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder="e.g., Aman, Priya, TechGamer"
              className="snap-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="review-feature" className="text-xs font-semibold text-[var(--muted)]">
              Favorite feature
            </label>
            <select
              id="review-feature"
              value={roleOrFeature}
              onChange={(e) => setRoleOrFeature(e.target.value)}
              className="snap-input w-full px-3.5 py-2.5 text-sm"
            >
              {FEATURE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="review-comment" className="text-xs font-semibold text-[var(--muted)]">
              Your review
            </label>
            <textarea
              id="review-comment"
              rows={3}
              maxLength={600}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell other creators how SnapThumb helped you..."
              className="snap-input w-full px-3.5 py-2.5 text-sm resize-y"
            />
            <div className="text-right text-[11px] font-mono text-[var(--muted)]">
              {comment.length}/600
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300"
            >
              {submitError}
            </div>
          )}

          {submitSuccess && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {submitSuccess}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="snap-primary-btn w-full min-h-[42px] px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Publishing...' : 'Post Review'}
          </button>
        </form>

        {/* Public Reviews Feed */}
        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="snap-card-inner p-4 space-y-2 animate-pulse"
                >
                  <div className="h-3.5 w-1/3 rounded bg-[var(--bg)]/60" />
                  <div className="h-3 w-full rounded bg-[var(--bg)]/60" />
                  <div className="h-3 w-2/3 rounded bg-[var(--bg)]/60" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void fetchReviews()}
                className="font-bold underline cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          ) : reviews.length === 0 ? (
            <div className="snap-card-inner p-8 text-center space-y-2">
              <div className="text-sm font-bold text-[var(--text)]">No reviews yet</div>
              <p className="text-xs text-[var(--muted)]">
                Be the first visitor to rate SnapThumb and help other creators discover it.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 max-h-[460px] overflow-y-auto pr-1">
              {reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="snap-card-inner p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-bold text-[var(--accent2)]">
                        {rev.reviewerName.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--text)] truncate">
                          {rev.reviewerName}
                        </div>
                        <div className="text-[11px] text-[var(--muted)] truncate">
                          {rev.roleOrFeature || 'Creator'}
                          {rev.createdAt ? ` · ${formatReviewDate(rev.createdAt)}` : ''}
                        </div>
                      </div>
                    </div>
                    <StarDisplay rating={rev.rating} />
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words">
                    {rev.comment}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
