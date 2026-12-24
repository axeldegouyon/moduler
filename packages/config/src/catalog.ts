import { z } from "zod";
import { countryCodeSchema, currencyCodeSchema, localeSchema } from "./money.js";

const text = z.string().trim().min(1);
const handle = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "must be a lower-case slug");
const price = z.number().nonnegative();
const prices = z
  .record(currencyCodeSchema, price)
  .refine((value) => Object.keys(value).length > 0, {
    message: "needs at least one currency",
  });

export const ATTRIBUTE_TYPES = ["text", "number", "boolean", "list"] as const;

/** A product attribute defined by the store, for example an ingredient list. */
const attributeSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, "must be a lower-case key"),
  label: text,
  type: z.enum(ATTRIBUTE_TYPES),
});
export type AttributeDefinition = z.output<typeof attributeSchema>;

const variantSchema = z.strictObject({
  sku: text,
  title: text,
  options: z.record(text, text).default({}),
  /** Weight in grams; a bundle without one weighs the sum of its components. */
  weightG: z.number().int().positive().optional(),
  prices,
  /** "Buy more, save more": unit price from a quantity. */
  tiers: z.array(z.strictObject({ from: z.number().int().min(2), prices })).default([]),
  supplier: z.strictObject({ sku: text, unitCost: price, currency: currencyCodeSchema }).optional(),
  /** Units available before the first supplier sync. */
  stock: z.number().int().nonnegative().optional(),
  /** The components of a bundle. */
  components: z
    .array(z.strictObject({ sku: text, quantity: z.number().int().positive() }))
    .default([]),
});

const productSchema = z.strictObject({
  handle,
  title: text,
  subtitle: text.optional(),
  description: z.string().default(""),
  categories: z.array(handle).default([]),
  images: z.array(z.url()).default([]),
  published: z.boolean().default(true),
  subscribable: z.boolean().default(false),
  attributes: z.record(z.string(), z.unknown()).default({}),
  safety: z
    .strictObject({
      manufacturerName: text,
      manufacturerAddress: text,
      manufacturerCountry: countryCodeSchema,
      responsiblePersonName: text.optional(),
      responsiblePersonAddress: text.optional(),
      identifier: text,
      warnings: z.record(localeSchema, text),
    })
    .optional(),
  claims: z
    .array(z.strictObject({ locale: localeSchema, text, evidence: text.optional() }))
    .default([]),
  variants: z.array(variantSchema).min(1),
});

/** The catalog of a store, versioned in its repo. */
export const catalogSeedSchema = z
  .strictObject({
    attributes: z.array(attributeSchema).default([]),
    categories: z
      .array(
        z.strictObject({
          handle,
          name: text,
          description: z.string().default(""),
          parent: handle.optional(),
        }),
      )
      .default([]),
    products: z.array(productSchema).min(1),
  })
  .superRefine((seed, ctx) => {
    const report = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const categories = new Set(seed.categories.map((category) => category.handle));
    const attributes = new Map(seed.attributes.map((attribute) => [attribute.key, attribute.type]));
    const variants = seed.products.flatMap((product) => product.variants);
    const simple = new Set(
      variants.filter((variant) => variant.components.length === 0).map((variant) => variant.sku),
    );
    const handles = new Set<string>();
    const skus = new Set<string>();

    seed.products.forEach((product, index) => {
      const path = ["products", index];
      if (handles.has(product.handle)) report([...path, "handle"], "is used twice");
      handles.add(product.handle);
      for (const category of product.categories) {
        if (!categories.has(category)) report([...path, "categories"], `${category} is unknown`);
      }
      for (const [key, value] of Object.entries(product.attributes)) {
        const type = attributes.get(key);
        if (!type) report([...path, "attributes", key], "is not a defined attribute");
        else if (!isAttributeValue(type, value)) {
          report([...path, "attributes", key], `must be a ${type}`);
        }
      }
      product.variants.forEach((variant, position) => {
        const at = [...path, "variants", position];
        if (skus.has(variant.sku)) report([...at, "sku"], "is used twice");
        skus.add(variant.sku);
        const isBundle = variant.components.length > 0;
        if (product.published && !variant.weightG && !isBundle)
          report([...at, "weightG"], "is required");
        for (const component of variant.components) {
          if (!simple.has(component.sku)) {
            report([...at, "components"], `${component.sku} is not a simple variant of this seed`);
          }
        }
      });
    });
  });

export type CatalogSeed = z.output<typeof catalogSeedSchema>;
export type CatalogSeedInput = z.input<typeof catalogSeedSchema>;

/**
 * Tell whether a value fits the type of a store attribute.
 *
 * @param type The attribute's type.
 * @param value The value.
 * @returns True when it fits.
 */
export function isAttributeValue(type: AttributeDefinition["type"], value: unknown): boolean {
  if (type === "list") {
    return Array.isArray(value) && value.every((entry) => typeof entry === "string");
  }
  return typeof value === (type === "text" ? "string" : type);
}
