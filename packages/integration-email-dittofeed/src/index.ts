import { defineIntegration } from "@modulerjs/config";
import { WORKSPACE_SECRETS, workspaceSettings } from "@modulerjs/integration-marketing-dittofeed";

/** Dittofeed, which sends the emails customers wait for. They are written in its editor. */
export const dittofeedEmail = defineIntegration({
  family: "email",
  name: "dittofeed",
  settings: workspaceSettings,
  secrets: () => WORKSPACE_SECRETS,
});
