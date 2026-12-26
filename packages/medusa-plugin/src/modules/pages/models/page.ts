import { model } from "@medusajs/framework/utils";
import { PageMedia } from "./page-media";
import { PageText } from "./page-text";

/** A page written in the admin. The storefront finds it by its type. */
export const Page = model
  .define("page", {
    id: model.id({ prefix: "page" }).primaryKey(),
    type: model.enum(["PAGE", "LEGAL", "BLOG"]),
    status: model.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
    /** What the store uses it for, such as `terms`. One page at most answers to each role. */
    role: model.text().nullable(),
    tags: model.array(),
    hero_media_id: model.text().nullable(),
    /** When it was first shown. */
    published_at: model.dateTime().nullable(),
    created_by: model.text(),
    updated_by: model.text(),
    texts: model.hasMany(() => PageText, { mappedBy: "page" }),
    media: model.hasMany(() => PageMedia, { mappedBy: "page" }),
  })
  .cascades({ delete: ["texts", "media"] })
  .indexes([{ on: ["role"], unique: true, where: "role is not null" }]);
