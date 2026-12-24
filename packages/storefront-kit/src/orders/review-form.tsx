"use client";

import { useEffect, useId, useState } from "react";
import { storeApi, StoreApiError } from "../client/api.js";
import {
  CheckField,
  ErrorMessage,
  Field,
  Form,
  Status,
  TextField,
  useErrorText,
} from "../client/form.js";
import { useLinkToken } from "../client/link-token.js";
import { useStore } from "../client/store.js";

const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

interface Line {
  id: string;
  title: string;
}

/** Lets a customer review what they received, from the link of their email. */
export function ReviewFormPage() {
  const { t, locale } = useStore();
  const token = useLinkToken();
  const toText = useErrorText();
  const [lines, setLines] = useState<Line[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSent, setSent] = useState(false);
  const [isTooBig, setTooBig] = useState(false);
  useEffect(() => {
    if (token === undefined) return;
    if (!token) {
      setError(t("reviews.invalid"));
      return;
    }
    storeApi<{ lines: Line[] }>("reviews/lookup", { method: "POST", body: { token } })
      .then((answer) => setLines(answer.lines))
      .catch((cause: unknown) =>
        setError(
          cause instanceof StoreApiError && cause.status === 404
            ? t("reviews.invalid")
            : toText(cause),
        ),
      );
  }, [token, t, toText]);

  if (isSent) return <Status>{t("reviews.sent")}</Status>;
  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!lines) return <Status>{t("common.loading")}</Status>;
  return (
    <Form
      className="mk-review-form"
      submit={t("reviews.send")}
      onSubmit={async (values, data) => {
        const photos = lines.map(
          ({ id }) => data.getAll(`photos-${id}`).filter((file) => (file as File).size) as File[],
        );
        const isRefused = photos.some(
          (files) => files.length > MAX_PHOTOS || files.some((file) => file.size > MAX_PHOTO_BYTES),
        );
        setTooBig(isRefused);
        if (isRefused) return;
        const reviews = await Promise.all(
          lines.map(async ({ id }, index) => ({
            line_id: id,
            rating: Number(values[`rating-${id}`]),
            title: values[`title-${id}`] || undefined,
            body: values[`body-${id}`],
            display_name: values.display_name,
            publish_consent: values.publish_consent === "yes",
            photos: await Promise.all(photos[index]!.map(toBase64)),
          })),
        );
        await storeApi("reviews", { method: "POST", body: { token, locale, reviews } });
        setSent(true);
      }}
    >
      {lines.map((line) => (
        <fieldset key={line.id}>
          <legend>{line.title}</legend>
          <RatingField name={`rating-${line.id}`} />
          <Field name={`title-${line.id}`} label={t("reviews.yourTitle")} required={false} />
          <TextField name={`body-${line.id}`} label={t("reviews.yourReview")} />
          <Field
            name={`photos-${line.id}`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            label={t("reviews.photos")}
            required={false}
          />
        </fieldset>
      ))}
      <Field
        name="display_name"
        label={t("reviews.displayName")}
        autoComplete="given-name"
        maxLength={60}
      />
      <CheckField name="publish_consent" label={t("reviews.consent")} required />
      <ErrorMessage>{isTooBig && t("reviews.tooManyPhotos")}</ErrorMessage>
    </Form>
  );
}

/** A rating from 1 to 5, chosen with the mouse, a finger or the arrow keys. */
function RatingField({ name }: { name: string }) {
  const { t } = useStore();
  const id = useId();
  return (
    <fieldset className="mk-rating-field">
      <legend>{t("reviews.yourRating")}</legend>
      {[1, 2, 3, 4, 5].map((rating) => (
        <label key={rating} htmlFor={`${id}-${rating}`}>
          <input id={`${id}-${rating}`} type="radio" name={name} value={rating} required />
          <span aria-hidden="true">{"★".repeat(rating)}</span>
          <span className="mk-visually-hidden">{t("reviews.rating", { rating })}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** @param file A photo. @returns Its content in base64. */
async function toBase64(file: File): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("The photo cannot be read"));
    reader.readAsDataURL(file);
  });
  return url.slice(url.indexOf(",") + 1);
}
