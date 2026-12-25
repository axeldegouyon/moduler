import { defineIntegration, secretName, z } from "@modulerjs/config";

/** How to reach a workspace of Dittofeed; its emails and its campaigns both need it. */
export const workspaceSettings = z.strictObject({
  url: z.url(),
  workspaceId: z.string().min(1),
  writeKeyEnv: secretName.default("DITTOFEED_WRITE_KEY"),
  adminKeyEnv: secretName.default("DITTOFEED_ADMIN_KEY"),
});

/** Dittofeed, which sends the campaigns to the people who agreed. */
export const dittofeedMarketing = defineIntegration({
  family: "marketing",
  name: "dittofeed",
  settings: workspaceSettings.extend({
    /** Opt-in subscription group of every marketing message; `npm run emails` creates it. */
    marketingGroupId: z.uuidv4("must be a version 4 UUID, which `uuidgen` makes"),
  }),
  secrets: ({ writeKeyEnv, adminKeyEnv }) => [writeKeyEnv, adminKeyEnv],
});
