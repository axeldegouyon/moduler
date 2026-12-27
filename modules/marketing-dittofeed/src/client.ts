import { createHmac } from "node:crypto";
import type { ContextOf } from "@modulerjs/config";
import type dittofeedMarketing from "./index.ts";

const TIMEOUT_MS = 10_000;

export interface DittofeedOptions {
  url: string;
  workspaceId: string;
  writeKey: string;
  adminKey: string;
  /** Key of the profile ids, so that an email is never used as an id. */
  signingSecret: string;
}

interface Resource {
  id: string;
  name: string;
  type?: string;
}

/** Raised when Dittofeed refuses a request; carries the status only. */
export class DittofeedError extends Error {
  readonly status: number;

  /** @param operation What was asked. @param status The HTTP status. */
  constructor(operation: string, status: number) {
    super(`Dittofeed ${operation} failed with status ${status}`);
    this.status = status;
    this.name = "DittofeedError";
  }
}

/**
 * Build the client of the store's Dittofeed.
 *
 * @param context The account of the store.
 * @returns The client.
 */
export function createDittofeedClient({
  settings,
  secrets,
  signingSecret,
}: ContextOf<typeof dittofeedMarketing>): DittofeedClient {
  return new DittofeedClient({
    url: settings.url,
    workspaceId: settings.workspaceId,
    writeKey: secrets.writeKey!,
    adminKey: secrets.adminKey!,
    signingSecret,
  });
}

/** HTTP client of the store's Dittofeed. */
export class DittofeedClient {
  private readonly options: DittofeedOptions;
  private readonly http: typeof fetch;

  /** @param options Address, workspace and keys. @param http The HTTP client. */
  constructor(options: DittofeedOptions, http: typeof fetch = (input, init) => fetch(input, init)) {
    this.options = options;
    this.http = http;
  }

  /**
   * Record an event on a profile.
   *
   * @param email The profile's email.
   * @param message The event; its id lets Dittofeed drop a repeat.
   * @throws {DittofeedError} If the call is refused.
   */
  async track(
    email: string,
    message: { id: string; event: string; properties: object; occurredAt?: Date },
  ): Promise<void> {
    await this.publicCall("track", {
      messageId: message.id,
      userId: this.userId(email),
      event: message.event,
      timestamp: message.occurredAt?.toISOString(),
      properties: message.properties,
    });
  }

  /**
   * List the resources of a kind in the workspace.
   *
   * @param kind The resources.
   * @returns The resources.
   * @throws {DittofeedError} If the call is refused.
   */
  async list(kind: "journeys" | "subscription-groups" | "user-properties"): Promise<Resource[]> {
    const response = await this.adminGet(`${kind}/`, new URLSearchParams());
    // A plain list, or an object with the list as its only value.
    const answer = (await response.json()) as object;
    return (Array.isArray(answer) ? answer : Object.values(answer)[0]) as Resource[];
  }

  /**
   * Create a resource of the workspace, or replace the one with the same name.
   *
   * @param kind The kind of resource.
   * @param resource The resource.
   * @returns Its id.
   * @throws {DittofeedError} If the call is refused.
   */
  async save(
    kind: "journeys" | "subscription-groups" | "user-properties" | "content/templates",
    resource: { name: string } & Record<string, unknown>,
  ): Promise<string> {
    const path = kind === "content/templates" ? kind : `${kind}/`;
    const response = await this.adminCall("PUT", path, resource);
    return ((await response.json()) as Resource).id;
  }

  /** @param email An email. @returns The stable, pseudonymous id of its profile. */
  userId(email: string): string {
    return createHmac("sha256", this.options.signingSecret)
      .update(`dittofeed:${email.trim().toLowerCase()}`)
      .digest("hex");
  }

  /**
   * Call the write API.
   *
   * @param operation The endpoint.
   * @param body The request.
   * @throws {DittofeedError} If the call is refused.
   */
  async publicCall(operation: "identify" | "track", body: object): Promise<void> {
    await this.call("POST", `/api/public/apps/${operation}`, this.options.writeKey, body);
  }

  /**
   * Read from the admin API.
   *
   * @param path The endpoint.
   * @param query The filters, without the workspace.
   * @returns The response.
   * @throws {DittofeedError} If the call is refused.
   */
  adminGet(path: string, query: URLSearchParams): Promise<Response> {
    query.set("workspaceId", this.options.workspaceId);
    return this.call("GET", `/api/admin/${path}?${query}`, `Bearer ${this.options.adminKey}`);
  }

  /**
   * Call the admin API.
   *
   * @param method The HTTP method.
   * @param path The endpoint.
   * @param body The request, without the workspace.
   * @returns The response.
   * @throws {DittofeedError} If the call is refused.
   */
  adminCall(method: string, path: string, body: object): Promise<Response> {
    return this.call(method, `/api/admin/${path}`, `Bearer ${this.options.adminKey}`, {
      workspaceId: this.options.workspaceId,
      ...body,
    });
  }

  /**
   * Send a request.
   *
   * @param method The HTTP method.
   * @param path The path.
   * @param authorization The authorization header.
   * @param body The JSON body.
   * @returns The response.
   * @throws {DittofeedError} If the status is not a success.
   */
  private async call(
    method: string,
    path: string,
    authorization: string,
    body?: object,
  ): Promise<Response> {
    const response = await this.http(new URL(path, this.options.url), {
      method,
      headers: { "content-type": "application/json", authorization },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new DittofeedError(`${method} ${path}`, response.status);
    return response;
  }
}
