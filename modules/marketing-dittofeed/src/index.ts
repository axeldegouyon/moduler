import { defineModule, z } from "@modulerjs/config";

/** Dittofeed, which sends the campaigns to the people who agreed. */
export const dittofeedMarketing = defineModule({
  family: "marketing",
  name: "dittofeed",
  title: "Dittofeed",
  settings: z.strictObject({
    url: z.url(),
    workspaceId: z.string().min(1),
    /** Opt-in subscription group of every marketing message; the button "Create the campaigns" makes it. */
    marketingGroupId: z.uuidv4("must be a version 4 UUID, which `uuidgen` makes"),
  }),
  secrets: ["writeKey", "adminKey"],
});

export default dittofeedMarketing;
