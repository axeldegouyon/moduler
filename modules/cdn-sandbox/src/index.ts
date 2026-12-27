import { defineModule } from "@modulerjs/config";
import { sandboxSettings } from "@modulerjs/config/sandbox";

/** A CDN that keeps nothing and says what it was asked to forget. For development only. */
export const cdnSandbox = defineModule({
  family: "cdn",
  name: "sandbox",
  title: "Sandbox",
  isSandbox: true,
  settings: sandboxSettings,
});

export default cdnSandbox;
