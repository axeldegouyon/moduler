import type { Preview } from "@storybook/nextjs-vite";
import { ANSWERS } from "../src/testing/answers.js";
import { fakeStoreApi, Store } from "../src/testing/fixtures.js";

/** Components are shown without styles, with a store that answers from memory. */
const preview: Preview = {
  parameters: { nextjs: { appDirectory: true }, a11y: { test: "error" } },
  decorators: [
    (Story, { parameters, globals }) => {
      window.fetch = fakeStoreApi({ ...ANSWERS, ...parameters.answers }).fetch;
      return (
        <Store locale={globals.locale as string}>
          <main>
            <Story />
          </main>
        </Store>
      );
    },
  ],
  globalTypes: {
    locale: {
      toolbar: { title: "Language", icon: "globe", items: ["en", "fr", "fr-BE"] },
    },
  },
  initialGlobals: { locale: "en" },
};

export default preview;
