import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { Modules } from "@medusajs/framework/utils";
import sharp from "sharp";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, eventually, getRuntime, seedStore, TEST_ENV } from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let key: object;
    let manager: { userId: string; config: object };
    let productId: string;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      key = { headers: { "x-publishable-api-key": publishableKey }, validateStatus: () => true };
      manager = await adminHeaders(getContainer(), true, "MANAGER");
      const products = getContainer().resolve(Modules.PRODUCT);
      [{ id: productId }] = (await products.listProducts({ handle: "sample-mug" })) as [
        { id: string },
      ];
    });

    const admin = (path: string, body?: object) =>
      body
        ? api.post(`/admin/${path}`, body, manager.config)
        : api.get(`/admin/${path}`, manager.config);
    const store = (path: string) => api.get(`/store/moduler/${path}`, key);
    const text = (title: string, over: object = {}) => ({
      title,
      content: `About ${title}`,
      ...over,
    });
    const page = (over: object = {}) => ({
      type: "BLOG",
      status: "PUBLISHED",
      tags: ["care"],
      texts: { en: text("Care for a mug") },
      ...over,
    });
    const addPicture = async (name = "mug.png") => {
      const file = await sharp({
        create: { width: 3000, height: 1500, channels: 3, background: "#336655" },
      })
        .withExif({ IFD0: { Copyright: "SECRET-PLACE" } })
        .png()
        .toBuffer();
      return admin("moduler/media", { name, content: file.toString("base64") });
    };

    describe("addresses", () => {
      const redirects = async () => (await store("redirects")).data.redirects;

      it("leads each old address of a product and a category to the current one", async () => {
        const { addressBook } = await getRuntime(getContainer());
        await addressBook.record("PRODUCT");
        await admin(`products/${productId}`, { handle: "cup" });
        await eventually(async () => (await redirects()).length === 1);
        await admin(`products/${productId}`, { handle: "goblet" });
        await eventually(async () => (await redirects()).length === 2);
        expect(await redirects()).toEqual([
          { kind: "PRODUCT", locale: "", from: "cup", to: "goblet" },
          { kind: "PRODUCT", locale: "", from: "sample-mug", to: "goblet" },
        ]);
        // Back to its first address: it leads nowhere else any more.
        await admin(`products/${productId}`, { handle: "sample-mug" });
        await eventually(async () =>
          (await redirects()).every(({ to }: any) => to === "sample-mug"),
        );
        expect(await redirects()).toHaveLength(2);

        const { data } = await admin("product-categories");
        const [category] = data.product_categories;
        await addressBook.record("CATEGORY");
        await admin(`product-categories/${category.id}`, { handle: "new-shelf" });
        await eventually(async () => (await redirects()).length === 3);
        expect((await redirects())[0]).toMatchObject({ kind: "CATEGORY", to: "new-shelf" });
      });

      it("keeps the address of a draft to itself", async () => {
        const { addressBook } = await getRuntime(getContainer());
        await addressBook.record("PRODUCT");
        await admin(`products/${productId}`, { status: "draft", handle: "secret-launch" });
        const { redirectStore } = await getRuntime(getContainer());
        await eventually(async () => (await redirectStore.listRedirects()).length === 1);
        expect(await redirects()).toEqual([]);
      });

      it("gives an old address to what takes it, and forgets what is deleted", async () => {
        const { redirectStore } = await getRuntime(getContainer());
        await redirectStore.record("PAGE", [{ entityId: "a", locale: "en", path: "one" }]);
        await redirectStore.record("PAGE", [{ entityId: "a", locale: "en", path: "two" }]);
        await redirectStore.record("PAGE", [{ entityId: "a", locale: "fr", path: "one" }]);
        expect(await redirectStore.listRedirects()).toMatchObject([{ from: "one", to: "two" }]);
        await redirectStore.record("PAGE", [{ entityId: "b", locale: "en", path: "one" }]);
        expect(await redirectStore.listRedirects()).toEqual([]);
        await redirectStore.record("PAGE", [{ entityId: "b", locale: "en", path: "three" }]);
        await redirectStore.forget("PAGE", ["b"]);
        expect(await redirectStore.listRedirects()).toEqual([]);
      });
    });

    describe("texts for search engines", () => {
      it("gives them in the language of the page, and in its base language", async () => {
        const path = `moduler/seo/products/${productId}`;
        const texts = { en: { title: "Mugs that last", description: "" }, fr: { title: "Mugs" } };
        expect((await admin(path, { texts })).status).toBe(204);
        expect((await admin(path)).data.texts).toEqual({
          en: { title: "Mugs that last", description: null },
          fr: { title: "Mugs", description: null },
        });
        const seo = async (locale: string) =>
          (await store(`products/${productId}?locale=${locale}`)).data.seo;
        expect(await seo("en")).toEqual({ title: "Mugs that last", description: null });
        expect(await seo("fr-BE")).toMatchObject({ title: "Mugs" });
        await admin(path, { texts: {} });
        expect(await seo("en")).toBeNull();
      });

      it("refuses an unknown language or product, and gives those of the categories", async () => {
        const texts = { en: { title: "Shelf", description: "All of it" } };
        expect((await admin("moduler/seo/products/prod_none", { texts })).status).toBe(404);
        expect((await admin(`moduler/seo/orders/${productId}`, { texts })).status).toBe(404);
        const wrong = await admin(`moduler/seo/products/${productId}`, { texts: { xx: {} } });
        expect(wrong.status).toBe(400);
        const { data } = await admin("product-categories");
        const [{ id }] = data.product_categories;
        await admin(`moduler/seo/categories/${id}`, { texts });
        expect((await store("seo/categories?locale=en")).data.seo).toEqual({ [id]: texts.en });
      });
    });

    describe("the media library", () => {
      it("keeps a clean picture, its texts, and its file while a page shows it", async () => {
        const added = await addPicture();
        expect(added.status).toBe(201);
        const { id, url, width, height } = added.data.media;
        expect([width, height]).toEqual([2560, 1280]);
        const files = getContainer().resolve(Modules.FILE);
        const { file_key } = await (
          await getRuntime(getContainer())
        ).mediaStore.retrieveMediaFile(id);
        const kept = await files.getAsBuffer(file_key);
        expect(kept.includes("SECRET-PLACE")).toBe(false);
        expect((await sharp(kept).metadata()).format).toBe("webp");

        expect((await admin(`moduler/media/${id}`, { alt: { en: "A mug", fr: "" } })).status).toBe(
          204,
        );
        const saved = await admin("moduler/pages", page({ hero_media_id: id }));
        expect(saved.status).toBe(201);
        const { data } = await admin("moduler/media?text=mug");
        expect(data).toMatchObject({
          count: 1,
          media: [{ id, alt: { en: "A mug" }, uses: [{ title: "Care for a mug" }] }],
        });
        expect((await store("pages")).data.pages[0].hero).toEqual({
          url,
          width,
          height,
          alt: { en: "A mug" },
        });

        const remove = () => api.delete(`/admin/moduler/media/${id}`, manager.config);
        const refused = await remove();
        expect(refused.status).toBe(400);
        expect(refused.data.message).toContain("Care for a mug");
        await api.delete(`/admin/moduler/pages/${saved.data.page.id}`, manager.config);
        expect((await remove()).status).toBe(204);
        await expect(files.getAsBuffer(file_key)).rejects.toThrow();
      });

      it("refuses what is not a photo", async () => {
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
        for (const content of [svg.toString("base64"), "", "not base64!"]) {
          const answer = await admin("moduler/media", { name: "x.svg", content });
          expect(answer.status).toBe(400);
        }
      });
    });

    describe("the page editor", () => {
      it("shows an article by its type, with an address made from its title", async () => {
        const { data } = await admin(
          "moduler/pages",
          page({
            texts: {
              en: text("Care for a mug", { description: "In short", seo_title: "Mug care" }),
              fr: text("Entretenir une tasse"),
            },
          }),
        );
        const { pages } = (await store("pages")).data;
        expect(pages).toMatchObject([
          { type: "BLOG", tags: ["care"], role: null, hero: null, texts: expect.any(Array) },
        ]);
        expect(
          Object.fromEntries(pages[0].texts.map((row: any) => [row.locale, row.path])),
        ).toEqual({ en: "blog/care-for-a-mug", fr: "blog/entretenir-une-tasse" });
        const english = pages[0].texts.find((row: any) => row.locale === "en");
        expect(english.seo).toEqual({ title: "Mug care", description: null });
        const content = await store(`pages/${data.page.id}/content?locale=fr`);
        expect(content.data).toEqual({ content: "About Entretenir une tasse", media: {} });
      });

      it("keeps a draft to itself", async () => {
        const { data } = await admin("moduler/pages", page({ status: "DRAFT" }));
        expect((await store("pages")).data.pages).toEqual([]);
        expect((await store(`pages/${data.page.id}/content?locale=en`)).status).toBe(404);
      });

      it("leads the old address of a page to the new one, in its language", async () => {
        const { data } = await admin("moduler/pages", page({ type: "PAGE" }));
        const { id, updated_at } = data.page;
        const texts = { en: text("Care for a mug", { path: "mug-care" }) };
        const saved = await admin(`moduler/pages/${id}`, page({ type: "PAGE", texts, updated_at }));
        expect(saved.status).toBe(200);
        expect((await store("redirects")).data.redirects).toEqual([
          { kind: "PAGE", locale: "en", from: "care-for-a-mug", to: "mug-care" },
        ]);
        // Someone who opened the page before that change does not undo it.
        const late = await admin(`moduler/pages/${id}`, page({ type: "PAGE", updated_at }));
        expect(late.status).toBe(409);
      });

      it("gives each role to one published page, and counts its versions", async () => {
        const terms = (title: string, over = {}) =>
          page({ type: "LEGAL", role: "terms", texts: { en: text(title) }, ...over });
        const first = (await admin("moduler/pages", terms("Terms"))).data.page;
        const moved = await admin("moduler/pages", terms("New terms"));
        expect(moved.data).toMatchObject({ page: { role: "terms" } });
        const second = moved.data.page;
        const roles = async () =>
          Object.fromEntries(
            (await store("pages")).data.pages.map((row: any) => [row.id, row.role]),
          );
        expect(await roles()).toEqual({ [first.id]: null, [second.id]: "terms" });
        expect((await admin("moduler/pages", terms("Draft", { status: "DRAFT" }))).status).toBe(
          400,
        );
        expect(await roles()).toEqual({ [first.id]: null, [second.id]: "terms" });

        const version = async () =>
          (await store("pages")).data.pages.find((row: any) => row.id === second.id).texts[0]
            .version;
        expect(await version()).toMatch(/^\d{4}-\d\d-\d\d\.1$/);
        const same = await admin(
          `moduler/pages/${second.id}`,
          terms("New terms", { updated_at: second.updated_at, tags: ["law"] }),
        );
        expect(await version()).toMatch(/\.1$/);
        await admin(
          `moduler/pages/${second.id}`,
          terms("Newer terms", { updated_at: same.data.page.updated_at }),
        );
        expect(await version()).toMatch(/\.2$/);
      });

      it.each([
        ["an address of the store", { type: "PAGE", texts: { en: text("Cart") } }, "cart"],
        ["an address that leaves the site", { texts: { en: text("A", { path: "../x" }) } }, "../x"],
        ["a title without plain letters", { texts: { en: text("茶碗") } }, "address"],
        ["an unknown language", { texts: { xx: text("A") } }, "xx"],
        ["no language", { texts: {} }, "one language"],
        ["a picture that does not exist", { hero_media_id: "media_none" }, "media_none"],
        [
          "a setting that is not public",
          { texts: { en: text("A", { content: "{{economics.marginFloorPercent}}" }) } },
          "economics.marginFloorPercent",
        ],
      ])("refuses %s", async (_name, over, message) => {
        const answer = await admin("moduler/pages", page(over));
        expect(answer.status).toBe(400);
        expect(answer.data.message).toContain(message);
      });

      it("refuses an address that another page has", async () => {
        await admin("moduler/pages", page());
        const answer = await admin("moduler/pages", page());
        expect(answer.status).toBe(422);
        expect(answer.data.message).toContain("blog/care-for-a-mug");
      });

      it("is closed to support", async () => {
        const { config } = await adminHeaders(getContainer(), true, "SUPPORT");
        for (const area of ["pages", "media", `seo/products/${productId}`]) {
          expect((await api.get(`/admin/moduler/${area}`, config)).status).toBe(403);
        }
      });
    });
  },
});
