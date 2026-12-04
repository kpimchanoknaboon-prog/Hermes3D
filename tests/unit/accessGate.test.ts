// @vitest-environment node

import { describe, expect, it } from "vitest";

describe("createAccessGate", () => {
  it("allows when token is unset", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "" });
    expect(gate.allowUpgrade({ headers: {} })).toBe(true);
  });

  it("rejects /api requests without cookie when enabled", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });

    let statusCode = 0;
    let ended = false;
    const res = {
      setHeader: () => {},
      end: () => {
        ended = true;
      },
      get statusCode() {
        return statusCode;
      },
      set statusCode(value: number) {
        statusCode = value;
      },
    };

    const handled = gate.handleHttp(
      { url: "/api/studio", headers: { host: "example.test" } },
      res
    );

    expect(handled).toBe(true);
    expect(statusCode).toBe(401);
    expect(ended).toBe(true);
  });

  it("allows upgrades when cookie matches", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    expect(
      gate.allowUpgrade({ headers: { cookie: "studio_access=abc" } })
    ).toBe(true);
  });

  it("returns 429 after repeated failed attempts", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });

    const createResponse = () => {
      let statusCode = 0;
      let body = "";
      return {
        setHeader: () => {},
        end: (value?: string) => {
          body = value ?? "";
        },
        get statusCode() {
          return statusCode;
        },
        set statusCode(value: number) {
          statusCode = value;
        },
        get body() {
          return body;
        },
      };
    };

    for (let index = 0; index < 9; index++) {
      const res = createResponse();
      gate.handleHttp(
        {
          url: "/api/studio",
          headers: { cookie: "studio_access=wrong" },
          socket: { remoteAddress: "203.0.113.5" },
        },
        res
      );
      expect(res.statusCode).toBe(401);
    }

    const limited = createResponse();
    gate.handleHttp(
      {
        url: "/api/studio",
        headers: { cookie: "studio_access=wrong" },
        socket: { remoteAddress: "203.0.113.5" },
      },
      limited
    );

    expect(limited.statusCode).toBe(429);
    expect(limited.body).toContain("Too many failed studio access attempts");
  });

  it("recovers immediately when a valid cookie is sent after throttling", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });

    const createResponse = () => {
      let statusCode = 0;
      let body = "";
      return {
        setHeader: () => {},
        end: (value?: string) => {
          body = value ?? "";
        },
        get statusCode() {
          return statusCode;
        },
        set statusCode(value: number) {
          statusCode = value;
        },
        get body() {
          return body;
        },
      };
    };

    for (let index = 0; index < 10; index++) {
      const res = createResponse();
      gate.handleHttp(
        {
          url: "/api/studio",
          headers: { cookie: "studio_access=wrong" },
          socket: { remoteAddress: "203.0.113.5" },
        },
        res
      );
    }

    expect(
      gate.allowUpgrade({
        headers: { cookie: "studio_access=abc" },
        socket: { remoteAddress: "203.0.113.5" },
      })
    ).toBe(true);

    const recovered = createResponse();
    gate.handleHttp(
      {
        url: "/api/studio",
        headers: { cookie: "studio_access=abc" },
        socket: { remoteAddress: "203.0.113.5" },
      },
      recovered
    );

    expect(recovered.statusCode).toBe(0);

    const afterReset = createResponse();
    gate.handleHttp(
      { url: "/api/studio", headers: {}, socket: { remoteAddress: "203.0.113.5" } },
      afterReset
    );

    expect(afterReset.statusCode).toBe(401);
    expect(afterReset.body).toContain("Studio access token required");
  });

  it("does not count requests without a cookie as failed attempts", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    const headers: Record<string, string> = {};
    const req = (url: string) => ({ url, headers, socket: { remoteAddress: "203.0.113.9" } });
    const createResponse = () => {
      const res = {
        statusCode: 0,
        headers: {} as Record<string, string>,
        setHeader(name: string, value: string) {
          res.headers[name.toLowerCase()] = value;
        },
        end: () => {},
      };
      return res;
    };

    // A phone that opened the page before scanning the QR link: many requests, no cookie.
    for (let index = 0; index < 25; index++) {
      const res = createResponse();
      gate.handleHttp(req("/"), res);
      expect(res.statusCode).toBe(401);
    }
    expect(gate.allowUpgrade(req("/"))).toBe(false);

    // Scanning the QR link afterwards still signs the device in.
    const signIn = createResponse();
    gate.handleHttp(req("/office?key=abc"), signIn);
    expect(signIn.statusCode).toBe(302);
    expect(signIn.headers["location"]).toBe("/office");
    expect(signIn.headers["set-cookie"]).toContain("studio_access=abc");
  });

  it("still throttles wrong keys from the QR link", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    const createResponse = () => ({ statusCode: 0, setHeader: () => {}, end: () => {} });
    const socket = { remoteAddress: "203.0.113.10" };

    for (let index = 0; index < 10; index++) {
      gate.handleHttp({ url: `/?key=guess${index}`, headers: {}, socket }, createResponse());
    }
    const limited = createResponse();
    gate.handleHttp({ url: "/?key=abc", headers: {}, socket }, limited);
    expect(limited.statusCode).toBe(429);
  });

  it("lets a direct loopback request in without the token", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    expect(
      gate.allowUpgrade({ headers: {}, socket: { remoteAddress: "127.0.0.1" } })
    ).toBe(true);
    expect(
      gate.allowUpgrade({ headers: {}, socket: { remoteAddress: "::1" } })
    ).toBe(true);
  });

  it.each([
    ["x-forwarded-for", "198.51.100.7"],
    ["forwarded", "for=198.51.100.7"],
    ["x-real-ip", "198.51.100.7"],
    ["tailscale-user-login", "someone@example.test"],
  ])("requires the token for loopback requests relayed by a proxy (%s)", async (header, value) => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    expect(
      gate.allowUpgrade({
        headers: { [header]: value },
        socket: { remoteAddress: "127.0.0.1" },
      })
    ).toBe(false);
    expect(
      gate.allowUpgrade({
        headers: { [header]: value, cookie: "studio_access=abc" },
        socket: { remoteAddress: "127.0.0.1" },
      })
    ).toBe(true);
  });

  it("requires the token for other devices on the home network", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    expect(
      gate.allowUpgrade({
        headers: {},
        socket: { remoteAddress: "192.168.1.23", localAddress: "192.168.1.10" },
      })
    ).toBe(false);
    expect(
      gate.allowUpgrade({
        headers: {},
        socket: { remoteAddress: "::ffff:192.168.1.23", localAddress: "::ffff:192.168.1.10" },
      })
    ).toBe(false);
  });

  it("lets the machine reach itself through its own LAN address", async () => {
    const { createAccessGate } = await import("../../server/access-gate");
    const gate = createAccessGate({ token: "abc" });
    expect(
      gate.allowUpgrade({
        headers: {},
        socket: { remoteAddress: "192.168.1.10", localAddress: "192.168.1.10" },
      })
    ).toBe(true);
  });
});
