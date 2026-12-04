import { describe, expect, it } from "vitest";
import {
  FAVICON_SIZE,
  remoteFaviconUrl,
  isRemotePlaceholder,
  siteFaviconUrl,
  localFaviconUrl,
  hashToColor,
  initialOf,
} from "./favicon";

describe("remoteFaviconUrl", () => {
  it("builds a gstatic faviconV2 URL for the hostname", () => {
    const raw = remoteFaviconUrl("https://github.com/foo");
    expect(raw).toBeDefined();
    const url = new URL(raw!);
    expect(url.origin).toBe("https://t3.gstatic.com");
    expect(url.pathname).toBe("/faviconV2");
    expect(url.searchParams.get("url")).toBe("https://github.com");
    expect(url.searchParams.get("size")).toBe(String(FAVICON_SIZE));
    expect(url.searchParams.get("fallback_opts")).toBe("TYPE,SIZE,URL");
  });

  it("keeps the subdomain — Google product icons differ per subdomain", () => {
    const url = new URL(remoteFaviconUrl("https://calendar.google.com/r")!);
    expect(url.searchParams.get("url")).toBe("https://calendar.google.com");
  });

  it("sends only scheme + hostname, never path, query, or credentials", () => {
    const url = new URL(
      remoteFaviconUrl("https://user:pw@example.com:8080/secret/path?token=1")!
    );
    expect(url.searchParams.get("url")).toBe("https://example.com");
  });

  it("returns undefined for invalid or non-http input", () => {
    expect(remoteFaviconUrl("not a url")).toBeUndefined();
    expect(remoteFaviconUrl("")).toBeUndefined();
    expect(remoteFaviconUrl("ftp://example.com/file")).toBeUndefined();
    expect(remoteFaviconUrl("javascript:alert(1)")).toBeUndefined();
  });
});

describe("siteFaviconUrl", () => {
  it("points at /favicon.ico on the shortcut's own origin", () => {
    expect(siteFaviconUrl("https://github.com/foo?tab=1#x")).toBe(
      "https://github.com/favicon.ico"
    );
  });

  it("keeps the port and the scheme — local dev servers are a main case", () => {
    expect(siteFaviconUrl("http://localhost:3000/app")).toBe(
      "http://localhost:3000/favicon.ico"
    );
  });

  it("drops credentials", () => {
    expect(siteFaviconUrl("https://user:pw@example.com/x")).toBe(
      "https://example.com/favicon.ico"
    );
  });

  it("returns undefined for invalid or non-http input", () => {
    expect(siteFaviconUrl("not a url")).toBeUndefined();
    expect(siteFaviconUrl("")).toBeUndefined();
    expect(siteFaviconUrl("file:///etc/passwd")).toBeUndefined();
    expect(siteFaviconUrl("javascript:alert(1)")).toBeUndefined();
  });
});

describe("isRemotePlaceholder", () => {
  it("flags gstatic's 16×16 'unknown host' globe", () => {
    expect(isRemotePlaceholder(16, 16)).toBe(true);
  });

  it("flags an image that decoded to nothing", () => {
    expect(isRemotePlaceholder(0, 0)).toBe(true);
  });

  it("accepts real icon sizes the service returns", () => {
    expect(isRemotePlaceholder(18, 18)).toBe(false);
    expect(isRemotePlaceholder(32, 32)).toBe(false);
    expect(isRemotePlaceholder(128, 128)).toBe(false);
  });

  it("accepts a non-square icon with one edge above the threshold", () => {
    expect(isRemotePlaceholder(16, 24)).toBe(false);
  });
});

describe("localFaviconUrl", () => {
  const base = "chrome-extension://abcdef/_favicon/";

  it("builds the _favicon URL with the full page URL and size", () => {
    const raw = localFaviconUrl("https://github.com/foo?tab=repos", base);
    expect(raw).toBeDefined();
    const url = new URL(raw!);
    expect(url.protocol).toBe("chrome-extension:");
    expect(url.pathname).toBe("/_favicon/");
    // Full URL on purpose: Chrome matches the exact visited page URL.
    expect(url.searchParams.get("pageUrl")).toBe(
      "https://github.com/foo?tab=repos"
    );
    expect(url.searchParams.get("size")).toBe(String(FAVICON_SIZE));
  });

  it("accepts an explicit size", () => {
    const url = new URL(localFaviconUrl("https://github.com", base, 64)!);
    expect(url.searchParams.get("size")).toBe("64");
  });

  it("returns undefined for invalid or non-http page URLs", () => {
    expect(localFaviconUrl("not a url", base)).toBeUndefined();
    expect(localFaviconUrl("", base)).toBeUndefined();
    expect(localFaviconUrl("file:///etc/passwd", base)).toBeUndefined();
  });

  it("returns undefined for an invalid base", () => {
    expect(localFaviconUrl("https://github.com", "not a base")).toBeUndefined();
  });
});

describe("hashToColor", () => {
  it("is deterministic", () => {
    expect(hashToColor("github.com")).toBe(hashToColor("github.com"));
  });

  it("returns a valid HSL string", () => {
    expect(hashToColor("github.com")).toMatch(/^hsl\(\d+,\s*\d+%,\s*\d+%\)$/);
  });

  it("differs for different hosts", () => {
    expect(hashToColor("github.com")).not.toBe(hashToColor("youtube.com"));
  });
});

describe("initialOf", () => {
  it("returns uppercase first letter of a label", () => {
    expect(initialOf("github")).toBe("G");
  });

  it("falls back to hostname initial when label empty", () => {
    expect(initialOf("", "github.com")).toBe("G");
  });

  it("returns ? when everything is empty", () => {
    expect(initialOf("", "")).toBe("?");
  });
});
