// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fileHandler } from "./files.js";

const get = (path: string) =>
  fileHandler("http://backend:9000")(new Request(`http://localhost:3000/static/${path}`));

describe("fileHandler", () => {
  it("shows a picture of the backend", async () => {
    const fetch = vi.fn(
      async () => new Response("x", { headers: { "content-type": "image/webp" } }),
    );
    vi.stubGlobal("fetch", fetch);
    const response = await get("1-a%20b.webp");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(fetch).toHaveBeenCalledWith(
      "http://backend:9000/static/1-a%20b.webp",
      expect.anything(),
    );
  });

  it.each(["private-1-orders.csv", "%70rivate-1.png", "PRIVATE-1.png", "..%2fadmin", "a/b", ""])(
    "never asks for %s",
    async (path) => {
      const fetch = vi.fn(
        async () => new Response("x", { headers: { "content-type": "image/png" } }),
      );
      vi.stubGlobal("fetch", fetch);
      const response = await get(path);
      expect(response.status).toBe(404);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("says when the backend does not answer", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("fetch failed")));
    expect((await get("1-a.webp")).status).toBe(503);
  });

  it("hides what is not a picture", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response("a;b", { headers: { "content-type": "text/csv" } }),
    );
    expect((await get("1-orders.csv")).status).toBe(404);
  });
});
