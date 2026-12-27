"use client";

import type { PaymentRendererProps } from "@modulerjs/config/browser";

/** Two buttons in the place of a bank. They are in English, because no customer sees them. */
export default function SandboxPayment({ start, finish, fail }: PaymentRendererProps) {
  const pay = async () => {
    fail(null);
    if (await start()) await finish();
  };
  return (
    <div>
      <button type="button" className="mk-button" onClick={() => void pay()}>
        Sandbox: pay
      </button>{" "}
      <button type="button" className="mk-button" onClick={() => fail()}>
        Sandbox: fail
      </button>
    </div>
  );
}
