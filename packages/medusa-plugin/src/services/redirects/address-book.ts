import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type PagesModuleService from "../../modules/pages/service";
import type RedirectsModuleService from "../../modules/redirects/service";
import type { PathKind, Redirect } from "../../modules/redirects/service";

/** What has an address in Medusa's catalog. */
export type CatalogKind = Exclude<PathKind, "PAGE">;

const ENTITIES: Readonly<Record<CatalogKind, string>> = {
  PRODUCT: "product",
  CATEGORY: "product_category",
};
/** Those that a visitor can open. */
const VISIBLE: Readonly<Record<CatalogKind, object>> = {
  PRODUCT: { status: "published" },
  CATEGORY: { is_active: true, is_internal: false },
};
const BATCH = 500;

/** Keeps the old addresses of the catalog, which Medusa forgets. */
export class AddressBook {
  /**
   * @param container Medusa's container.
   * @param store The addresses.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly store: RedirectsModuleService,
  ) {}

  /**
   * Record the current addresses of products or categories.
   *
   * @param kind Which ones.
   * @param ids Their ids; all of them by default.
   */
  async record(kind: CatalogKind, ids?: string[]): Promise<void> {
    const query = this.container.resolve(ContainerRegistrationKeys.QUERY);
    for (let skip = 0; ; skip += BATCH) {
      const { data } = await query.graph({
        entity: ENTITIES[kind],
        fields: ["id", "handle"],
        ...(ids && { filters: { id: ids } }),
        pagination: { take: BATCH, skip, order: { id: "ASC" } },
      });
      const rows = data as unknown as { id: string; handle: string }[];
      await this.store.record(
        kind,
        rows.map(({ id, handle }) => ({ entityId: id, path: handle })),
      );
      if (rows.length < BATCH) return;
    }
  }

  /**
   * List the old addresses that lead somewhere. Those of a draft are left out: its new address may
   * say what the store is preparing.
   *
   * @param pages The pages of the editor.
   * @returns The redirects.
   */
  async redirects(
    pages: Pick<PagesModuleService, "listPages">,
  ): Promise<Omit<Redirect, "entity_id">[]> {
    const redirects = await this.store.listRedirects();
    const idsOf = (kind: PathKind) => [
      ...new Set(redirects.flatMap((row) => (row.kind === kind ? [row.entity_id] : []))),
    ];
    const published = await pages.listPages(
      { id: idsOf("PAGE"), status: "PUBLISHED" },
      { select: ["id"], take: null as never },
    );
    const visible = new Set([
      ...published.map(({ id }) => id),
      ...(await this.visible("PRODUCT", idsOf("PRODUCT"))),
      ...(await this.visible("CATEGORY", idsOf("CATEGORY"))),
    ]);
    return redirects.flatMap(({ entity_id, ...redirect }) =>
      visible.has(entity_id) ? [redirect] : [],
    );
  }

  /** @param kind Which ones. @param ids Their ids. @returns Those that a visitor can open. */
  private async visible(kind: CatalogKind, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: ENTITIES[kind],
      fields: ["id"],
      filters: { id: ids, ...VISIBLE[kind] } as never,
    });
    return (data as unknown as { id: string }[]).map(({ id }) => id);
  }
}
