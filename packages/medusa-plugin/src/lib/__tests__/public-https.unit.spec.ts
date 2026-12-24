import dns from "node:dns";
import {
  assertPublicHttpsUrl,
  ForbiddenDestinationError,
  isPublicAddress,
  postToPublicHttps,
} from "../public-https";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "not-an-ip",
  ])("refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));

  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])("accepts %s", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
});

describe("assertPublicHttpsUrl", () => {
  it.each([
    "http://example.com",
    "ftp://example.com",
    "https://localhost/hook",
    "https://127.0.0.1/hook",
    "https://2130706433/hook",
    "https://0x7f.1/hook",
    "https://[::1]/hook",
    "https://metadata.internal/hook",
    "https://user:pass@example.com/hook",
    "nonsense",
  ])("refuses %s", (url) =>
    expect(() => assertPublicHttpsUrl(url)).toThrow(ForbiddenDestinationError),
  );

  it("accepts a public HTTPS URL", () => {
    expect(assertPublicHttpsUrl("https://hooks.example.com/a").hostname).toBe("hooks.example.com");
  });
});

describe("postToPublicHttps", () => {
  it("refuses a public name that resolves to a private address", async () => {
    jest
      .spyOn(dns, "lookup")
      .mockImplementation(((
        _host: string,
        _options: object,
        done: (error: null, addresses: object[]) => void,
      ) => done(null, [{ address: "10.0.0.5", family: 4 }])) as never);
    await expect(postToPublicHttps("https://rebind.example.com", "{}", {}, 1000)).rejects.toThrow(
      "private or local address",
    );
  });
});
