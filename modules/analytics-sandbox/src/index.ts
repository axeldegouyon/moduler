import { defineModule } from "@modulerjs/config";
import { sandboxSettings } from "@modulerjs/config/sandbox";

/** An analytics tool that only shows what it receives. For development only. */
export const analyticsSandbox = defineModule({
  family: "analytics",
  name: "sandbox",
  title: "Sandbox",
  isSandbox: true,
  settings: sandboxSettings,
  purposes: () => ["ANALYTICS"],
  forBrowser: () => ({}),
});

export default analyticsSandbox;
