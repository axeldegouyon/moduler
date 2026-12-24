import { afterEach, describe, expect, it, vi } from "vitest";
import { Backend } from "./backend.js";

const backend = () => new Backend({ url: "http://backend.test", publishableKey: "pk_sample" });
const answerWith = (response: Response) => {
  const fetch = vi.fn((_url: URL, _init: RequestInit) => Promise.resolve(response));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("Backend", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns the JSON of an answer, and null when it is empty", async () => {
    const fetch = answerWith(Response.json({ id: "cart_1" }));
    expect(await backend().call("/store/carts/cart_1")).toEqual({ id: "cart_1" });
    expect(new Headers(fetch.mock.calls[0]![1].headers).get("x-publishable-api-key")).toBe(
      "pk_sample",
    );
    for (const empty of [new Response(null, { status: 204 }), new Response("Accepted")]) {
      answerWith(empty);
      expect(await backend().call("/store/moduler/sign-in", { method: "POST" })).toBeNull();
    }
  });

  it("passes on a refusal, and hides the details of a failure", async () => {
    answerWith(Response.json({ message: "Unknown cart" }, { status: 404 }));
    await expect(backend().call("/store/carts/x")).rejects.toMatchObject({
      status: 404,
      message: "Unknown cart",
    });
    answerWith(Response.json({ message: "password=secret" }, { status: 500 }));
    await expect(backend().call("/store/carts/x")).rejects.toMatchObject({
      status: 503,
      message: "The store does not answer",
    });
  });
});
