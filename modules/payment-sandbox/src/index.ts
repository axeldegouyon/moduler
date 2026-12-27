import { defineModule, z } from "@modulerjs/config";

/** Payments that move no money. For development only: every order is free. */
export const paymentSandbox = defineModule({
  family: "payment",
  name: "sandbox",
  title: "Sandbox",
  isSandbox: true,
  settings: z.strictObject({
    /** What the bank answers to a customer who pays: `accept` or `decline`. */
    answer: z.enum(["accept", "decline"]).default("accept"),
  }),
  methods: ["Test"],
  forBrowser: () => ({}),
});

export default paymentSandbox;
