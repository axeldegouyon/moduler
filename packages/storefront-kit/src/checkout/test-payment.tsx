"use client";

import type { PaymentRendererProps } from "@modulerjs/config/browser";
import { ErrorMessage, useTask } from "../client/form.js";
import { useStore } from "../client/store.js";

/** Places an order without money, in development and automated tests. */
export default function TestPayment({ start, finish }: PaymentRendererProps) {
  const { t } = useStore();
  const task = useTask(async () => {
    if (await start()) await finish();
  });
  return (
    <div className="mk-payment">
      <ErrorMessage>{task.error}</ErrorMessage>
      <button
        type="button"
        className="mk-button"
        disabled={task.isRunning}
        onClick={() => void task.run()}
      >
        {t("checkout.payTest")}
      </button>
    </div>
  );
}
