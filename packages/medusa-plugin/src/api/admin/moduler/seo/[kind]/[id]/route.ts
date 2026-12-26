import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "zod";
import { idText, parseInput } from "../../../../../../lib/http";
import type { SeoKind } from "../../../../../../modules/seo/service";
import { getRuntime } from "../../../../../../runtime";

const KINDS: Readonly<Record<string, SeoKind>> = { products: "PRODUCT", categories: "CATEGORY" };

const seoSchema = z.strictObject({
  texts: z.record(
    z.string().max(20),
    z.strictObject({
      title: z.string().trim().max(120).default(""),
      description: z.string().trim().max(320).default(""),
    }),
  ),
});

/** @param req A request. @returns What it is about. @throws {MedusaError} If it is unknown. */
async function subjectOf(req: MedusaRequest): Promise<{ kind: SeoKind; id: string }> {
  const kind = KINDS[req.params.kind!];
  const id = parseInput(idText, req.params.id);
  const products = req.scope.resolve(Modules.PRODUCT);
  const [found] =
    kind === "PRODUCT"
      ? await products.listProducts({ id }, { select: ["id"] })
      : kind === "CATEGORY"
        ? await products.listProductCategories({ id }, { select: ["id"] })
        : [];
  if (!kind || !found) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown product or category");
  }
  return { kind, id };
}

/** Give what search engines show of a product or a category, in each language. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { seoStore, config } = await getRuntime(req.scope);
  const { kind, id } = await subjectOf(req);
  const rows = await seoStore.listSeoTexts({ kind, entity_id: id });
  res.json({
    locales: config.locales,
    texts: Object.fromEntries(
      rows.map(({ locale, title, description }) => [locale, { title, description }]),
    ),
  });
}

/** Replace what search engines show of a product or a category. */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { texts } = parseInput(seoSchema, req.body);
  const { seoStore, storefrontCache, config } = await getRuntime(req.scope);
  const unknown = Object.keys(texts).filter((locale) => !config.locales.includes(locale));
  if (unknown.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The store has no language ${unknown.join(", ")}`,
    );
  }
  const { kind, id } = await subjectOf(req);
  await seoStore.replace(
    kind,
    id,
    Object.fromEntries(
      Object.entries(texts).map(([locale, { title, description }]) => [
        locale,
        { title: title || null, description: description || null },
      ]),
    ),
  );
  await storefrontCache.expireCatalog();
  res.sendStatus(204);
}
