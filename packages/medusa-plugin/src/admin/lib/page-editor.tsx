import { Button, Input, Label, Tabs, Text, Textarea } from "@medusajs/ui";
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useAction } from "./api";
import { MarkdownField } from "./markdown-field";
import { type MediaItem, MediaPicker } from "./media";
import { useText } from "./text";
import { Choice, ConfirmButton, Panel } from "./ui";

const NO_ROLE = "NO_ROLE";

/** A page in one language, as the form holds it. */
interface PageText {
  title: string;
  path: string;
  description: string;
  content: string;
  seo_title: string;
  seo_description: string;
}

interface SavedPage {
  id: string;
  type: string;
  status: string;
  role: string | null;
  tags: string[];
  hero_media_id: string | null;
  updated_at: string;
  texts: ({ locale: string } & { [Name in keyof PageText]: string | null })[];
}

/** What the editor opens. */
export interface EditorData {
  /** Undefined for a new page. */
  page?: SavedPage;
  media?: Record<string, { url: string }>;
  locales: string[];
  roles: string[];
  store_url?: string;
}

const EMPTY: PageText = {
  title: "",
  path: "",
  description: "",
  content: "",
  seo_title: "",
  seo_description: "",
};

/** @param page A saved page. @returns Its texts by language, as the form holds them. */
function textsOf(page: SavedPage | undefined): Record<string, PageText> {
  return Object.fromEntries(
    (page?.texts ?? []).map((row) => [
      row.locale,
      {
        title: row.title ?? "",
        // The label of the field shows the start of the address.
        path: (row.path ?? "").replace(/^blog\//, ""),
        description: row.description ?? "",
        content: row.content ?? "",
        seo_title: row.seo_title ?? "",
        seo_description: row.seo_description ?? "",
      },
    ]),
  );
}

/** A labelled part of the form. */
function Labelled(props: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} size="small">
        {props.label}
      </Label>
      {props.children(id)}
      {props.hint && (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {props.hint}
        </Text>
      )}
    </div>
  );
}

/** Asks before the tab is closed while something is not saved. */
function useLeaveWarning(hasChanges: boolean) {
  useEffect(() => {
    if (!hasChanges) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasChanges]);
}

/** The fields of a page in one language. */
function TextFields(props: {
  text: PageText;
  prefix: string;
  pictures: Readonly<Record<string, string>>;
  onChange: (changes: Partial<PageText>) => void;
  onPicture: (item: MediaItem) => void;
}) {
  const { text, prefix, pictures, onChange, onPicture } = props;
  const { t } = useText();
  return (
    <div className="flex flex-col gap-4">
      <Labelled label={t("pages.title")}>
        {(id) => (
          <Input
            id={id}
            required
            maxLength={120}
            value={text.title}
            onChange={({ target }) => onChange({ title: target.value })}
          />
        )}
      </Labelled>
      <Labelled label={`${t("pages.path")} (${prefix}…)`} hint={t("pages.pathHint")}>
        {(id) => (
          <Input
            id={id}
            maxLength={100}
            value={text.path}
            onChange={({ target }) => onChange({ path: target.value })}
          />
        )}
      </Labelled>
      <Labelled label={t("pages.description")} hint={t("pages.descriptionHint")}>
        {(id) => (
          <Textarea
            id={id}
            rows={2}
            maxLength={320}
            value={text.description}
            onChange={({ target }) => onChange({ description: target.value })}
          />
        )}
      </Labelled>
      <MarkdownField
        value={text.content}
        pictures={pictures}
        onChange={(content) => onChange({ content })}
        onPicture={onPicture}
      />
      <Labelled label={t("pages.seoTitle")} hint={t("seo.titleHint")}>
        {(id) => (
          <Input
            id={id}
            maxLength={120}
            placeholder={text.title}
            value={text.seo_title}
            onChange={({ target }) => onChange({ seo_title: target.value })}
          />
        )}
      </Labelled>
      <Labelled label={t("pages.seoDescription")} hint={t("seo.descriptionHint")}>
        {(id) => (
          <Textarea
            id={id}
            rows={2}
            maxLength={320}
            placeholder={text.description}
            value={text.seo_description}
            onChange={({ target }) => onChange({ seo_description: target.value })}
          />
        )}
      </Labelled>
    </div>
  );
}

/** Writes a page in every language of the store. */
export function PageEditor({ data, onSaved }: { data: EditorData; onSaved: () => void }) {
  const { page, locales, roles, store_url: storeUrl } = data;
  const { t } = useText();
  const navigate = useNavigate();
  const { isRunning, run } = useAction();
  const [hasChanges, setChanged] = useState(false);
  const [locale, setLocale] = useState(page?.texts[0]?.locale ?? locales[0]!);
  const [texts, setTexts] = useState(() => textsOf(page));
  const [values, setValues] = useState({
    type: page?.type ?? "BLOG",
    status: page?.status ?? "DRAFT",
    role: page?.role ?? NO_ROLE,
    tags: page?.tags.join(", ") ?? "",
    hero: page?.hero_media_id ?? null,
  });
  const [pictures, setPictures] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(data.media ?? {}).map(([id, { url }]) => [id, url])),
  );
  useLeaveWarning(hasChanges);

  const change = (changes: Partial<typeof values>) => {
    setValues((current) => ({ ...current, ...changes }));
    setChanged(true);
  };
  const changeText = (changes: Partial<PageText>) => {
    setTexts((current) => ({
      ...current,
      [locale]: { ...(current[locale] ?? EMPTY), ...changes },
    }));
    setChanged(true);
  };
  const removeLanguage = () => {
    setTexts(({ [locale]: _removed, ...others }) => others);
    setChanged(true);
  };
  const addPicture = ({ id, url }: MediaItem) =>
    setPictures((current) => ({ ...current, [id]: url }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = {
      type: values.type,
      status: values.status,
      role: values.role === NO_ROLE ? null : values.role,
      tags: values.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      hero_media_id: values.hero,
      texts,
      ...(page && { updated_at: page.updated_at }),
    };
    void run(async () => {
      const saved = await api<{ page: { id: string } }>(page ? `pages/${page.id}` : "pages", {
        method: "POST",
        body,
      });
      setChanged(false);
      if (page) onSaved();
      else navigate(`/supplier/pages/${saved.page.id}`, { replace: true });
    }, t("pages.saved"));
  };

  const saved = page?.texts.find((row) => row.locale === locale);
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Panel
        title={page?.texts[0]?.title ?? t("pages.new")}
        actions={
          <>
            <Button size="small" variant="transparent" asChild>
              <Link to="/supplier/pages">{t("pages.back")}</Link>
            </Button>
            {page?.status === "PUBLISHED" && saved && (
              <Button size="small" variant="secondary" asChild>
                <a href={`${storeUrl}/${locale}/${saved.path}`} target="_blank" rel="noreferrer">
                  {t("pages.view")}
                </a>
              </Button>
            )}
            {page && (
              <ConfirmButton
                button={t("common.delete")}
                title={t("pages.delete")}
                description={t("pages.deleteText")}
                onConfirm={() =>
                  run(async () => {
                    await api(`pages/${page.id}`, { method: "DELETE" });
                    navigate("/supplier/pages", { replace: true });
                  }, t("pages.deleted"))
                }
              />
            )}
            <Button size="small" type="submit" isLoading={isRunning}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 px-6 py-4 md:grid-cols-2">
          <Labelled label={t("pages.type")} hint={t("pages.typeHint")}>
            {() => (
              <Choice
                label={t("pages.type")}
                value={values.type}
                options={["BLOG", "LEGAL", "PAGE"]}
                onChange={(type) => change({ type, ...(type === "BLOG" && { role: NO_ROLE }) })}
              />
            )}
          </Labelled>
          <Labelled label={t("common.status")}>
            {() => (
              <Choice
                label={t("common.status")}
                value={values.status}
                options={["DRAFT", "PUBLISHED"]}
                onChange={(status) =>
                  change({ status, ...(status === "DRAFT" && { role: NO_ROLE }) })
                }
              />
            )}
          </Labelled>
          {values.type !== "BLOG" && values.status === "PUBLISHED" && (
            <Labelled label={t("pages.role")} hint={t("pages.roleHint")}>
              {() => (
                <Choice
                  label={t("pages.role")}
                  value={values.role}
                  options={[NO_ROLE, ...roles]}
                  onChange={(role) => change({ role })}
                />
              )}
            </Labelled>
          )}
          <Labelled label={t("pages.tags")} hint={t("pages.tagsHint")}>
            {(id) => (
              <Input
                id={id}
                value={values.tags}
                maxLength={800}
                onChange={({ target }) => change({ tags: target.value })}
              />
            )}
          </Labelled>
          <div className="flex flex-col items-start gap-2">
            <Text size="small" weight="plus">
              {t("pages.hero")}
            </Text>
            {values.hero && (
              <img src={pictures[values.hero]} alt="" className="max-h-40 rounded-lg" />
            )}
            <div className="flex gap-2">
              <MediaPicker
                button={t("media.choose")}
                onChoose={(item) => {
                  addPicture(item);
                  change({ hero: item.id });
                }}
              />
              {values.hero && (
                <Button
                  size="small"
                  variant="transparent"
                  type="button"
                  onClick={() => change({ hero: null })}
                >
                  {t("pages.removeHero")}
                </Button>
              )}
            </div>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("pages.heroHint")}
            </Text>
          </div>
        </div>
        <Tabs value={locale} onValueChange={setLocale} className="px-6 py-4">
          <Tabs.List aria-label={t("pages.languages")}>
            {locales.map((name) => (
              <Tabs.Trigger key={name} value={name}>
                {name}
                {texts[name] && " ✓"}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {/* One language at a time, whose fields are built again for each. */}
          <Tabs.Content value={locale} key={locale} className="pt-4">
            <TextFields
              text={texts[locale] ?? EMPTY}
              prefix={`/${locale}/${values.type === "BLOG" ? "blog/" : ""}`}
              pictures={pictures}
              onChange={changeText}
              onPicture={addPicture}
            />
            {texts[locale] && Object.keys(texts).length > 1 && (
              <Button
                size="small"
                variant="transparent"
                type="button"
                className="mt-4"
                onClick={removeLanguage}
              >
                {t("pages.removeLanguage")}
              </Button>
            )}
          </Tabs.Content>
        </Tabs>
      </Panel>
    </form>
  );
}
