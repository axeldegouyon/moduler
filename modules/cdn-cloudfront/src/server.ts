import { randomUUID } from "node:crypto";
import {
  CdnError,
  type ContentDeliveryNetwork,
  type ContextOf,
  defineServer,
} from "@modulerjs/config";
import { AwsClient } from "aws4fetch";
import cloudfront from "./index.ts";

const API = "https://cloudfront.amazonaws.com/2020-05-31/distribution";
const TIMEOUT_MS = 10_000;
/** CloudFront answers these with a status that says "wrong request", though they only mean "wait". */
const BUSY = /TooManyInvalidationsInProgress|Throttling|TooManyRequests/;

/**
 * Empties the cache of a CloudFront distribution, always whole: Amazon bills each path and each
 * label it is given, and everything is one path.
 */
export class CloudFrontCdn implements ContentDeliveryNetwork {
  readonly #address: string;
  readonly #aws: AwsClient;
  readonly #http: typeof fetch;

  /** @param context The store and the account. @param http The HTTP client. */
  constructor(
    { settings, secrets }: ContextOf<typeof cloudfront>,
    http: typeof fetch = (input, init) => fetch(input, init),
  ) {
    this.#address = `${API}/${settings.distributionId}/invalidation`;
    this.#http = http;
    this.#aws = new AwsClient({
      accessKeyId: secrets.accessKeyId!,
      secretAccessKey: secrets.secretAccessKey!,
      service: "cloudfront",
      // CloudFront is one service for the world, and signs its requests there.
      region: "us-east-1",
    });
  }

  /** @inheritdoc */
  async purge(): Promise<void> {
    const request = await this.#aws.sign(this.#address, {
      method: "POST",
      headers: { "content-type": "application/xml" },
      body: invalidationOf("/*"),
    });
    let status: number;
    let answer: string;
    try {
      const response = await this.#http(request, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return;
      status = response.status;
      answer = await response.text();
    } catch {
      throw new CdnError("no answer", true);
    }
    throw new CdnError(`status ${status}`, status === 429 || status >= 500 || BUSY.test(answer));
  }
}

/** @param path What to forget. @returns The request, with a reference that makes it a new one. */
function invalidationOf(path: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<InvalidationBatch xmlns="http://cloudfront.amazonaws.com/doc/2020-05-31/">',
    `<Paths><Quantity>1</Quantity><Items><Path>${path}</Path></Items></Paths>`,
    `<CallerReference>${randomUUID()}</CallerReference>`,
    "</InvalidationBatch>",
  ].join("");
}

export default defineServer(cloudfront, (context) => new CloudFrontCdn(context));
