import { model } from "@medusajs/framework/utils";
import { MediaText } from "./media-text";

/** A picture of the library. The file itself is in the file storage. */
export const MediaFile = model
  .define("media_file", {
    id: model.id({ prefix: "media" }).primaryKey(),
    /** Its name in the file storage. */
    file_key: model.text(),
    url: model.text(),
    /** The name of the file that was sent, to find it again. */
    name: model.text().searchable(),
    width: model.number(),
    height: model.number(),
    /** In bytes, once re-encoded. */
    size: model.number(),
    uploaded_by: model.text(),
    texts: model.hasMany(() => MediaText, { mappedBy: "media" }),
  })
  .cascades({ delete: ["texts"] });
