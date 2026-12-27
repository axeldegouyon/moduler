import { defineModule, z } from "@modulerjs/config";

/** What Umami's script receives. */
export interface UmamiBrowserSettings {
  scriptUrl: string;
  websiteId: string;
  hostUrl?: string;
  sessionReplay: boolean;
}

/** Umami, from version 3.1 for the session replays. It counts visits without any cookie. */
export const umami = defineModule({
  family: "analytics",
  name: "umami",
  title: "Umami",
  settings: z.strictObject({
    scriptUrl: z.url(),
    websiteId: z.string().min(1),
    /** Where the data goes, when it is not where the script comes from. */
    hostUrl: z.url().optional(),
    /** Records the sessions of the visitors who agree to analytics. */
    sessionReplay: z.boolean().default(false),
  }),
  purposes: ({ sessionReplay }) => (sessionReplay ? ["ANALYTICS"] : []),
  origins: ({ scriptUrl, hostUrl }) => {
    const script = new URL(scriptUrl).origin;
    return { script: [script], connect: [hostUrl ? new URL(hostUrl).origin : script] };
  },
  forBrowser: (settings) => ({ ...settings }) satisfies UmamiBrowserSettings,
});

export default umami;
