import { describe, expect, it } from "vitest";
import { createPairing } from "./pairing.ts";
import { SUBPROTOCOL } from "./protocol.ts";

const origin = "http://localhost:4390";
const host = "127.0.0.1:4388";

function setup() {
  let now = 0;
  const pairing = createPairing({
    token: "t".repeat(64),
    origin,
    host: () => host,
    now: () => now,
  });
  const allows = (secret: string, from: string | undefined = origin, at = host) =>
    pairing.allows({ origin: from, host: at, protocols: [SUBPROTOCOL, secret] });
  return { pairing, allows, wait: (ms: number) => (now += ms) };
}

describe("pairing", () => {
  it("takes the code once", () => {
    const { pairing, allows } = setup();
    const code = `code.${pairing.newCode().value}`;
    expect(allows(code)).toBe(true);
    expect(allows(code)).toBe(false);
  });

  it("takes the token each time", () => {
    const { allows } = setup();
    expect(allows(`token.${"t".repeat(64)}`)).toBe(true);
    expect(allows(`token.${"t".repeat(64)}`)).toBe(true);
  });

  it("refuses an old code", () => {
    const { pairing, allows, wait } = setup();
    const code = `code.${pairing.newCode().value}`;
    wait(10 * 60 * 1000 + 1);
    expect(allows(code)).toBe(false);
  });

  it("refuses another site, no site and a rebound name, even with the token", () => {
    const { pairing, allows } = setup();
    const token = `token.${"t".repeat(64)}`;
    expect(allows(token, "https://evil.example")).toBe(false);
    expect(allows(token, "http://localhost:4391")).toBe(false);
    expect(allows(token, origin, "evil.example:4388")).toBe(false);
    expect(pairing.allows({ origin: undefined, host, protocols: [SUBPROTOCOL, token] })).toBe(
      false,
    );
  });

  it("refuses a wrong or missing secret", () => {
    const { allows } = setup();
    expect(allows("token.nope")).toBe(false);
    expect(allows("")).toBe(false);
  });
});
