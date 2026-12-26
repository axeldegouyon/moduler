import { Button, Drawer, Input, Text } from "@medusajs/ui";
import { type ReactNode, useId, useState } from "react";
import { api, useAction, useApi } from "./api";
import { useText } from "./text";
import { Pager, Ready } from "./ui";

/** A picture of the library. */
export interface MediaItem {
  id: string;
  url: string;
  name: string;
  width: number;
  height: number;
  alt: Record<string, string>;
  uses: { page_id: string; title: string }[];
}

export interface MediaPage {
  media: MediaItem[];
  count: number;
  locales: string[];
}

const PAGE = 24;

/** @param file A file. @returns Its content in base64. */
async function toBase64(file: File): Promise<string> {
  const reader = new FileReader();
  await new Promise((resolve, reject) => {
    reader.onload = resolve;
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return (reader.result as string).split(",")[1] ?? "";
}

/** A button that adds pictures to the library, one after the other. */
export function UploadButton({ onDone }: { onDone: () => void }) {
  const { t } = useText();
  const { isRunning, run } = useAction(onDone);
  const id = useId();
  const upload = async (files: File[]) => {
    for (const file of files) {
      await api("media", {
        method: "POST",
        body: { name: file.name.slice(-120), content: await toBase64(file) },
      });
    }
  };
  return (
    <>
      <input
        id={id}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // The same file can then be chosen again, after an error for example.
          target.value = "";
          if (files.length > 0) void run(() => upload(files), t("media.added"));
        }}
      />
      <Button
        size="small"
        variant="secondary"
        type="button"
        isLoading={isRunning}
        onClick={() => document.getElementById(id)?.click()}
      >
        {t("media.add")}
      </Button>
    </>
  );
}

/** The pictures of the library, with a search and a button to add some. */
export function MediaGrid(props: {
  /** What is shown below each picture. */
  children: (item: MediaItem, page: MediaPage, reload: () => void) => ReactNode;
}) {
  const { t } = useText();
  const [text, setText] = useState("");
  const [offset, setOffset] = useState(0);
  const query = new URLSearchParams({
    limit: `${PAGE}`,
    offset: `${offset}`,
    ...(text && { text }),
  });
  const loaded = useApi<MediaPage>(`media?${query}`);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 px-6 py-4">
        <Input
          type="search"
          size="small"
          aria-label={t("common.search")}
          placeholder={t("common.search")}
          value={text}
          maxLength={200}
          onChange={({ target }) => {
            setText(target.value);
            setOffset(0);
          }}
        />
        <UploadButton onDone={loaded.reload} />
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("media.hint")}
        </Text>
      </div>
      <Ready of={loaded}>
        {(page) => (
          <>
            {page.media.length === 0 && (
              <Text className="px-6 py-4 text-ui-fg-subtle">{t("media.none")}</Text>
            )}
            <ul className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-3 lg:grid-cols-4">
              {page.media.map((item) => (
                <li key={item.id} className="flex min-w-0 flex-col gap-2">
                  <img
                    src={item.url}
                    alt={Object.values(item.alt)[0] ?? ""}
                    loading="lazy"
                    className="aspect-square w-full rounded-lg bg-ui-bg-subtle object-contain"
                  />
                  {props.children(item, page, loaded.reload)}
                </li>
              ))}
            </ul>
            <Pager offset={offset} limit={PAGE} count={page.count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </>
  );
}

/** A button that opens the library to choose a picture. */
export function MediaPicker(props: { button: string; onChoose: (item: MediaItem) => void }) {
  const { t } = useText();
  const [isOpen, setOpen] = useState(false);
  return (
    <Drawer open={isOpen} onOpenChange={setOpen}>
      <Drawer.Trigger asChild>
        <Button size="small" variant="secondary" type="button">
          {props.button}
        </Button>
      </Drawer.Trigger>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{t("media.choose")}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="overflow-y-auto p-0">
          <MediaGrid>
            {(item) => (
              <Button
                size="small"
                variant="secondary"
                type="button"
                aria-label={t("media.chooseOne", { name: item.name })}
                onClick={() => {
                  props.onChoose(item);
                  setOpen(false);
                }}
              >
                {t("common.choose")}
              </Button>
            )}
          </MediaGrid>
        </Drawer.Body>
      </Drawer.Content>
    </Drawer>
  );
}
