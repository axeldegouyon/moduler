import { lookup as dnsLookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const blocked = new BlockList();
const V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
for (const [network, prefix] of V4) blocked.addSubnet(network, prefix, "ipv4");

/** Only global unicast IPv6 is public; the ranges below are carved out of it. */
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
for (const [network, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
] as [string, number][]) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** Raised when a destination is not a public HTTPS address. */
export class ForbiddenDestinationError extends Error {
  /** @param reason Why the destination is refused. */
  constructor(reason: string) {
    super(`Destination refused: ${reason}`);
    this.name = "ForbiddenDestinationError";
  }
}

/**
 * Tell whether an IP address is on the public internet.
 *
 * @param address An IPv4 or IPv6 address.
 * @returns False for private, local, reserved and malformed addresses.
 */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return publicV6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

/**
 * Check the form of a webhook URL. The address is checked again at each connection.
 *
 * @param value The URL.
 * @returns The parsed URL.
 * @throws {ForbiddenDestinationError} If it is not a plain HTTPS URL to a public host.
 */
export function assertPublicHttpsUrl(value: string): URL {
  if (!URL.canParse(value)) throw new ForbiddenDestinationError("not a valid URL");
  const url = new URL(value);
  if (url.protocol !== "https:") throw new ForbiddenDestinationError("HTTPS is required");
  if (url.username || url.password) throw new ForbiddenDestinationError("credentials in the URL");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) {
    throw new ForbiddenDestinationError("private or local address");
  }
  if (!isIP(host) && (!host.includes(".") || /\.(local|internal|localhost)$/i.test(host))) {
    throw new ForbiddenDestinationError("local host name");
  }
  return url;
}

/** Resolves a host and refuses it if any of its addresses is not public. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
      return callback(new ForbiddenDestinationError("private or local address"), "", 0);
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
};

/**
 * POST a body to a public HTTPS address. The connection uses the very address that was
 * checked, so a DNS answer that changes in between cannot reach a private host, and
 * redirects are not followed.
 *
 * @param target The destination.
 * @param body The body to send.
 * @param headers The request headers.
 * @param timeoutMs Total time allowed.
 * @returns The response status.
 * @throws {ForbiddenDestinationError} If the destination is not public.
 * @throws {Error} If the connection fails or times out.
 */
export function postToPublicHttps(
  target: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<number> {
  const url = assertPublicHttpsUrl(target);
  return new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      {
        method: "POST",
        headers: { ...headers, "content-length": String(Buffer.byteLength(body)) },
        lookup: publicLookup,
        signal: AbortSignal.timeout(timeoutMs),
      },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}
