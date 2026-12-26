"use client";

import { useState } from "react";
import { storeApi } from "../client/api.js";
import { useTask } from "../client/form.js";
import { useStore } from "../client/store.js";
import type { Review, ReviewPage } from "../data/types.js";
import { Picture } from "../components/picture.js";

const PAGE = 10;

/** A rating as stars, read aloud as a sentence. */
export function Stars({ rating }: { rating: number }) {
  const { t, locale } = useStore();
  const text = rating.toLocaleString(locale, { maximumFractionDigits: 1 });
  const full = Math.round(rating);
  return (
    <span className="mk-stars" role="img" aria-label={t("reviews.rating", { rating: text })}>
      {"★".repeat(full)}
      {"☆".repeat(5 - full)}
    </span>
  );
}

/** The average rating, with a link to the reviews. */
export function RatingSummary(props: { rating: { count: number; average: number | null } }) {
  const { count, average } = props.rating;
  const { t } = useStore();
  if (!average) return null;
  return (
    <a href="#reviews" className="mk-rating">
      <Stars rating={average} /> {t("reviews.count", { count })}
    </a>
  );
}

/** Photos sent by customers, right below the buy area. */
export function PhotoStrip({ reviews }: { reviews: Review[] }) {
  const { t } = useStore();
  const photos = reviews.flatMap((review) =>
    review.photos.map((src) => ({ src, name: review.display_name, rating: review.rating })),
  );
  if (photos.length === 0) return null;
  return (
    <ul className="mk-photos">
      {photos.slice(0, 8).map((photo) => (
        <li key={photo.src}>
          <a href="#reviews">
            <Picture
              src={photo.src}
              alt={t("reviews.photo", { name: photo.name })}
              width={160}
              height={160}
            />
          </a>
          <Stars rating={photo.rating} />
        </li>
      ))}
    </ul>
  );
}

/** The published reviews of a product. */
export function Reviews({ productId, first }: { productId: string; first: ReviewPage }) {
  const { t, date } = useStore();
  const [reviews, setReviews] = useState(first.reviews);
  const more = useTask(async () => {
    const page = await storeApi<ReviewPage>(`products/${productId}/reviews`, {
      query: { limit: PAGE, offset: reviews.length },
    });
    setReviews([...reviews, ...page.reviews]);
  });
  return (
    <section id="reviews" className="mk-reviews">
      <h2>{t("reviews.title")}</h2>
      <p className="mk-reviews-origin">{t("reviews.verified")}</p>
      {first.average ? (
        <p>
          <Stars rating={first.average} /> {t("reviews.count", { count: first.count })}
        </p>
      ) : (
        <p>{t("reviews.none")}</p>
      )}
      <ul>
        {reviews.map((review) => (
          <li key={review.id} lang={review.locale}>
            <Stars rating={review.rating} />
            {review.title && <h3>{review.title}</h3>}
            <p>{review.body}</p>
            {review.photos.map((src) => (
              <Picture
                key={src}
                src={src}
                alt={t("reviews.photo", { name: review.display_name })}
                width={160}
                height={160}
              />
            ))}
            <p className="mk-reviews-author">
              {review.display_name}, {date(review.created_at, true)}
            </p>
          </li>
        ))}
      </ul>
      {reviews.length < first.count && (
        <button
          type="button"
          className="mk-button-secondary"
          disabled={more.isRunning}
          onClick={() => void more.run()}
        >
          {t("reviews.more")}
        </button>
      )}
    </section>
  );
}
