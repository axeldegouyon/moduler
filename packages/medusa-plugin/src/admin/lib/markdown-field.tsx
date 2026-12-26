import { Button, Tabs, Text, Textarea } from "@medusajs/ui";
import { useId, useRef } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import { type MediaItem, MediaPicker } from "./media";
import { useText } from "./text";

const MEDIA = "media:";

/** How a button of the toolbar changes the text: what it puts around it, or before each line. */
type Mark = { around: [string, string] } | { before: string };

const MARKS = [
  ["heading", { before: "## " }],
  ["bold", { around: ["**", "**"] }],
  ["italic", { around: ["_", "_"] }],
  ["link", { around: ["[", "](https://)"] }],
  ["list", { before: "- " }],
  ["quote", { before: "> " }],
] as const satisfies readonly (readonly [string, Mark])[];

/** @param text A selection. @param mark A mark. @returns The selection with the mark. */
function apply(text: string, mark: Mark): string {
  if ("around" in mark) return `${mark.around[0]}${text}${mark.around[1]}`;
  return text
    .split("\n")
    .map((line) => `${mark.before}${line}`)
    .join("\n");
}

/** A text in Markdown, with buttons for its marks, the pictures of the library and a preview. */
export function MarkdownField(props: {
  value: string;
  /** The address of each picture that the text can show, by id. */
  pictures: Readonly<Record<string, string>>;
  onChange: (value: string) => void;
  onPicture: (item: MediaItem) => void;
}) {
  const { value, pictures, onChange, onPicture } = props;
  const { t } = useText();
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const replaceSelection = (change: (selected: string) => string) => {
    const { selectionStart, selectionEnd } = area.current ?? {
      selectionStart: value.length,
      selectionEnd: value.length,
    };
    const text = change(value.slice(selectionStart, selectionEnd));
    onChange(value.slice(0, selectionStart) + text + value.slice(selectionEnd));
    area.current?.focus();
  };
  return (
    <Tabs defaultValue="write">
      <Tabs.List>
        <Tabs.Trigger value="write">{t("pages.write")}</Tabs.Trigger>
        <Tabs.Trigger value="preview">{t("pages.preview")}</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="write" className="flex flex-col gap-2 pt-3">
        <div className="flex flex-wrap gap-2">
          {MARKS.map(([name, mark]) => (
            <Button
              key={name}
              size="small"
              variant="secondary"
              type="button"
              onClick={() => replaceSelection((selected) => apply(selected, mark))}
            >
              {t(`pages.${name}`)}
            </Button>
          ))}
          <MediaPicker
            button={t("pages.picture")}
            onChoose={(item) => {
              onPicture(item);
              // Without a text of its own, it uses the description of the library.
              replaceSelection((selected) => `![${selected}](${MEDIA}${item.id})`);
            }}
          />
        </div>
        <Textarea
          ref={area}
          rows={22}
          value={value}
          maxLength={200_000}
          aria-label={t("pages.content")}
          aria-describedby={`${id}-hint`}
          className="font-mono"
          onChange={({ target }) => onChange(target.value)}
        />
        <Text id={`${id}-hint`} size="xsmall" className="text-ui-fg-subtle">
          {t("pages.contentHint")}
        </Text>
      </Tabs.Content>
      <Tabs.Content value="preview" className="pt-3">
        <div className="flex flex-col gap-3 [&_a]:underline [&_h2]:text-xl [&_h3]:text-lg [&_h2]:font-medium [&_h3]:font-medium [&_ol]:list-decimal [&_ol]:pl-5 [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
          <Markdown
            remarkPlugins={[remarkGfm]}
            urlTransform={(url, key) =>
              key === "src" ? (pictures[url.slice(MEDIA.length)] ?? "") : defaultUrlTransform(url)
            }
            components={{
              // The title of the page is above the content.
              h1: "h2",
              img: ({ src, alt }) =>
                src ? <img src={src} alt={alt ?? ""} className="max-w-full rounded-lg" /> : null,
            }}
          >
            {value}
          </Markdown>
        </div>
      </Tabs.Content>
    </Tabs>
  );
}
