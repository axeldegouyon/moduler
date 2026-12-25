import type { ConsentPurpose } from "@modulerjs/config";

/** Tells whether a person agreed to a purpose. */
export interface ConsentChecker {
  allows(
    subject: { subjectId: string; customerId?: string | null },
    purpose: ConsentPurpose,
  ): Promise<boolean>;
}
