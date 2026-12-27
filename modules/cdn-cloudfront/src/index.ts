import { defineModule, z } from "@modulerjs/config";

/** Amazon CloudFront, when the domain of the store goes through it. */
export const cloudfront = defineModule({
  family: "cdn",
  name: "cloudfront",
  title: "Amazon CloudFront",
  settings: z.strictObject({
    /** The distribution in front of the store, which serves this store only. */
    distributionId: z.string().regex(/^[A-Z0-9]+$/, "must be the id of a distribution"),
  }),
  /** The key of a user who can only invalidate the pages of this distribution. */
  secrets: ["accessKeyId", "secretAccessKey"],
});

export default cloudfront;
