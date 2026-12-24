import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { REVIEWS_MODULE } from "..";
import * as models from "../models";
import type ReviewsModuleService from "../service";
import type { ReviewInput } from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<ReviewsModuleService>({
  moduleName: REVIEWS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const review = (line: string, over: Partial<ReviewInput> = {}): ReviewInput => ({
      orderLineItemId: line,
      productId: "prod_1",
      rating: 5,
      body: "Works well",
      displayName: "Sample",
      locale: "fr",
      publishConsent: true,
      photos: [],
      ...over,
    });
    const submit = async (line: string, over: Partial<ReviewInput> = {}) => {
      const token = await service.issueInvite(`order_${line}`, 30);
      await service.submitReviews(token!, [review(line, over)]);
      const [stored] = await service.listReviews({ order_line_item_id: line });
      return stored;
    };

    describe("review links", () => {
      it("stores the token hashed", async () => {
        const token = await service.issueInvite("order_1", 30);
        const [invite] = await service.listReviewInvites({ order_id: "order_1" });
        expect(invite.token_hash).not.toContain(token!);
        expect(await service.findInvitedOrder(token!)).toBe("order_1");
      });

      it("works once, even when submitted twice at the same time", async () => {
        const token = (await service.issueInvite("order_1", 30))!;
        const results = await Promise.allSettled([
          service.submitReviews(token, [review("a")]),
          service.submitReviews(token, [review("b")]),
        ]);
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(await service.findInvitedOrder(token)).toBeNull();
        expect(await service.issueInvite("order_1", 30)).toBeNull();
      });

      it("refuses an unknown or expired link", async () => {
        await expect(service.submitReviews("nope", [review("a")])).rejects.toThrow("not valid");
        const token = (await service.issueInvite("order_1", 30))!;
        const [invite] = await service.listReviewInvites({ order_id: "order_1" });
        await service.updateReviewInvites({ id: invite.id, expires_at: new Date(0) });
        await expect(service.submitReviews(token, [review("a")])).rejects.toThrow("not valid");
      });

      it("keeps the link usable when the submission is refused", async () => {
        const token = (await service.issueInvite("order_1", 30))!;
        const photos = Array(4).fill({ fileKey: "k", url: "u" });
        await expect(service.submitReviews(token, [review("a", { photos })])).rejects.toThrow();
        await expect(service.submitReviews(token, [review("a", { rating: 6 })])).rejects.toThrow();
        expect(await service.findInvitedOrder(token)).toBe("order_1");
      });
    });

    describe("publication", () => {
      it("shows only moderated reviews, photo reviews first, with the average", async () => {
        const plain = await submit("a", { rating: 4 });
        const photo = await submit("b", { photos: [{ fileKey: "k", url: "u" }] });
        await submit("c", { rating: 1 });
        await service.moderate(photo.id, "PUBLISHED", "user_1");
        await service.moderate(plain.id, "PUBLISHED", "user_1");
        const page = await service.listPublished("prod_1", { skip: 0, take: 10 });
        expect(page.reviews.map((r) => r.id)).toEqual([photo.id, plain.id]);
        expect(page).toMatchObject({ count: 2, average: 4.5 });
      });

      it("never publishes without the customer's agreement", async () => {
        const { id } = await submit("a", { publishConsent: false });
        await expect(service.moderate(id, "PUBLISHED", "user_1")).rejects.toThrow("agree");
      });
    });
  },
});
