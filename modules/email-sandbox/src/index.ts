import { defineModule } from "@modulerjs/config";
import { sandboxSettings } from "@modulerjs/config/sandbox";

/** Emails that stay on this computer, to read them in a browser. For development only. */
export const emailSandbox = defineModule({
  family: "email",
  name: "sandbox",
  title: "Sandbox",
  isSandbox: true,
  settings: sandboxSettings,
});

export default emailSandbox;
