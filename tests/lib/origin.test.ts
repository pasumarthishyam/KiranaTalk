import { describe, expect, it } from "vitest";
import { getEnv } from "@/lib/env";
import { originFrom } from "@/lib/origin";

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

describe("originFrom", () => {
  it("uses the configured address when there is one", () => {
    expect(originFrom(headers({ host: "localhost:3000" }), "https://kirana.example.com")).toBe(
      "https://kirana.example.com",
    );
  });

  it("names the site from Host and takes only the scheme from the proxy", () => {
    expect(originFrom(headers({ host: "kirana.example.com", "x-forwarded-proto": "https" }), null)).toBe(
      "https://kirana.example.com",
    );
    expect(
      originFrom(headers({ host: "kirana.example.com", "x-forwarded-proto": "http, https" }), null),
    ).toBe("http://kirana.example.com");
  });

  it("never lets a client name the site through X-Forwarded-Host", () => {
    expect(
      originFrom(headers({ host: "kirana.example.com", "x-forwarded-host": "attacker.example" }), null),
    ).toBe("https://kirana.example.com");
    expect(originFrom(headers({ "x-forwarded-host": "attacker.example" }), null)).toBe(
      "http://localhost:3000",
    );
  });

  it("takes a public host as https and a local one as http", () => {
    expect(originFrom(headers({ host: "kirana.example.com" }), null)).toBe("https://kirana.example.com");
    expect(originFrom(headers({ host: "localhost:3000" }), null)).toBe("http://localhost:3000");
    expect(originFrom(headers({ host: "127.0.0.1:3312" }), null)).toBe("http://127.0.0.1:3312");
    expect(originFrom(headers({ host: "192.168.1.5:3000" }), null)).toBe("http://192.168.1.5:3000");
    expect(originFrom(headers({ host: "172.17.0.2:3000" }), null)).toBe("http://172.17.0.2:3000");
    expect(originFrom(headers({ host: "app.localhost:3000" }), null)).toBe("http://app.localhost:3000");
    expect(originFrom(headers({ host: "172.32.0.1" }), null)).toBe("https://172.32.0.1");
  });

  it("falls back to localhost on a missing or malformed host", () => {
    expect(originFrom(headers({}), null)).toBe("http://localhost:3000");
    expect(originFrom(headers({ host: "evil.example/path?x=<script>" }), null)).toBe("http://localhost:3000");
    expect(originFrom(headers({ host: "a b" }), null)).toBe("http://localhost:3000");
    // These pass the host pattern but are not addresses: the result must still be a usable URL.
    for (const host of ["example.com:99999", "999.0.0.1", "1.2.3.4.5", "[:::::]"]) {
      const origin = originFrom(headers({ host }), null);
      expect(origin, host).toBe("http://localhost:3000");
      expect(() => new URL(origin)).not.toThrow();
    }
  });

  it("ignores a forwarded scheme that is not http or https", () => {
    expect(originFrom(headers({ host: "kirana.example.com", "x-forwarded-proto": "javascript" }), null)).toBe(
      "https://kirana.example.com",
    );
  });
});

describe("PUBLIC_BASE_URL", () => {
  it("is optional", () => {
    expect(getEnv({}).publicBaseUrl).toBeNull();
    expect(getEnv({ PUBLIC_BASE_URL: "  " }).publicBaseUrl).toBeNull();
  });

  it("keeps the origin only: the app is served from the root of its host", () => {
    expect(getEnv({ PUBLIC_BASE_URL: "https://kirana.example.com/" }).publicBaseUrl).toBe(
      "https://kirana.example.com",
    );
    expect(getEnv({ PUBLIC_BASE_URL: "https://example.com/shop/" }).publicBaseUrl).toBe(
      "https://example.com",
    );
    expect(getEnv({ PUBLIC_BASE_URL: "http://localhost:3000" }).publicBaseUrl).toBe("http://localhost:3000");
  });

  it("treats the placeholder and anything that is not a web address as not set", () => {
    expect(getEnv({ PUBLIC_BASE_URL: "https://your-live-link-here" }).publicBaseUrl).toBeNull();
    expect(getEnv({ PUBLIC_BASE_URL: "https://your-live-link" }).publicBaseUrl).toBeNull();
    expect(getEnv({ PUBLIC_BASE_URL: "kirana.example.com" }).publicBaseUrl).toBeNull();
    expect(getEnv({ PUBLIC_BASE_URL: "ftp://kirana.example.com" }).publicBaseUrl).toBeNull();
  });
});
