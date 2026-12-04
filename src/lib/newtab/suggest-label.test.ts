import { describe, expect, it } from "vitest";
import { suggestLabel } from "./suggest-label";

describe("suggestLabel", () => {
  it("reverses subdomains into brand + product order", () => {
    expect(suggestLabel("https://calendar.google.com")).toBe(
      "Google Calendar"
    );
    expect(suggestLabel("https://console.cloud.google.com/run")).toBe(
      "Google Cloud Console"
    );
    expect(suggestLabel("https://zeetab.zacca.dev")).toBe("Zacca Zeetab");
  });

  it("capitalizes a bare domain", () => {
    expect(suggestLabel("https://github.com/foo")).toBe("Github");
  });

  it("uppercases short tokens (acronym heuristic, ≤3 chars)", () => {
    expect(suggestLabel("https://www.cnn.com")).toBe("CNN");
    expect(suggestLabel("https://aws.amazon.com")).toBe("Amazon AWS");
    expect(suggestLabel("https://x.com")).toBe("X");
  });

  it("drops generic prefixes (www, m, mobile) but never the whole name", () => {
    expect(suggestLabel("https://m.youtube.com")).toBe("Youtube");
    expect(suggestLabel("https://mobile.twitter.com")).toBe("Twitter");
    expect(suggestLabel("https://www.com")).toBe("WWW");
  });

  it("handles two-level TLDs", () => {
    expect(suggestLabel("https://news.bbc.co.uk")).toBe("BBC News");
    expect(suggestLabel("https://mercadolivre.com.br")).toBe("Mercadolivre");
  });

  it("splits hyphenated names into words", () => {
    expect(suggestLabel("https://mercado-livre.com.br")).toBe(
      "Mercado Livre"
    );
  });

  it("accepts scheme-less input, like the dialog's url field", () => {
    expect(suggestLabel("calendar.google.com")).toBe("Google Calendar");
  });

  it("returns IP hosts verbatim", () => {
    expect(suggestLabel("http://192.168.0.10:8080")).toBe("192.168.0.10");
  });

  it("capitalizes single-label hosts", () => {
    expect(suggestLabel("http://localhost:3000")).toBe("Localhost");
  });

  it("returns undefined for invalid input", () => {
    expect(suggestLabel("")).toBeUndefined();
    expect(suggestLabel("not a url")).toBeUndefined();
  });
});
