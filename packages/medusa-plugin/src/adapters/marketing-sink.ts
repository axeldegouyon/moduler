import type {
  ContactResolver,
  DeliveryResult,
  EventSink,
  MarketingGateway,
  OutboundEvent,
} from "@modulerjs/config";

/** Sends events to the marketing tool, only for people whose email the store knows. */
export class MarketingSink implements EventSink {
  readonly purpose = null;

  /**
   * @param marketing The tool. It applies the marketing consent itself, per contact.
   * @param contacts Finds the email of an event.
   * @param enrich Adds what the emails need and the outbox must not keep, such as signed links.
   */
  constructor(
    private readonly marketing: Pick<MarketingGateway, "track">,
    private readonly contacts: ContactResolver,
    private readonly enrich: (event: OutboundEvent, locale: string | null) => Promise<object>,
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const contact = await this.contacts.resolve(event);
    if (!contact) return { status: "SKIPPED_NO_EMAIL" };
    try {
      const extra = await this.enrich(event, contact.locale ?? null);
      await this.marketing.track(contact.email, {
        ...event,
        properties: { ...event.properties, ...extra },
      });
      return { status: "SENT" };
    } catch (error) {
      const { status } = error as { status?: unknown };
      return { status: "RETRY", responseCode: typeof status === "number" ? status : undefined };
    }
  }
}
