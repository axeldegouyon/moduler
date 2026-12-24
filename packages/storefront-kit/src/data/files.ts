/**
 * Build the handler of `/static/[...path]`: it shows the pictures the backend keeps on its
 * disk, and nothing else.
 *
 * @param backendUrl Where the backend is.
 * @returns The handler.
 */
export function fileHandler(backendUrl: string): (request: Request) => Promise<Response> {
  return async (request) => {
    const name = decode(new URL(request.url).pathname.split("/static/")[1] ?? "");
    // Exports hold customer data and start with "private-"; they never leave this way.
    if (!name || /[/\\]|^\.|^private-/i.test(name)) return NOT_FOUND();
    const file = await fetch(`${backendUrl}/static/${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!file) return new Response(null, { status: 503 });
    const type = file.headers.get("content-type") ?? "";
    if (!file.ok || !type.startsWith("image/")) return NOT_FOUND();
    return new Response(file.body, {
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=31536000, immutable",
        // An SVG file opened on its own must not run scripts.
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "x-content-type-options": "nosniff",
      },
    });
  };
}

const NOT_FOUND = () => new Response(null, { status: 404 });

/** @param name A name from an address. @returns It, decoded, or nothing when it cannot be. */
function decode(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return "";
  }
}
