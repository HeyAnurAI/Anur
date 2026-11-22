import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { keepOneFeed } from "./squirrel-feed.ts";

describe("the Mac installer's feed", () => {
  it("is given once and follows each new download", async () => {
    const source = createServer((request, response) => {
      response.end(JSON.stringify({ url: request.url, auth: request.headers.authorization }));
    });
    await new Promise<void>((resolve) => source.listen(0, "127.0.0.1", resolve));
    const at = `http://127.0.0.1:${String((source.address() as AddressInfo).port)}`;
    const point = vi.fn<(feed: { url: string; headers?: Record<string, string> }) => void>();
    const installer = { setFeedURL: point as (feed: { url: string }) => void };
    await keepOneFeed(installer);

    const read = async (): Promise<unknown> =>
      (await fetch(point.mock.calls[0]?.[0].url ?? "")).json();
    installer.setFeedURL({ url: `${at}/v2`, headers: { Authorization: "two" } } as { url: string });
    expect(await read()).toEqual({ url: "/v2", auth: "two" });
    installer.setFeedURL({ url: `${at}/v3`, headers: { Authorization: "three" } } as {
      url: string;
    });
    expect(await read()).toEqual({ url: "/v3", auth: "three" });
    expect(point).toHaveBeenCalledTimes(1);

    const relay = new URL(point.mock.calls[0]?.[0].url ?? "").origin;
    expect((await fetch(`${relay}/guessed`)).status).toBe(404);
    source.close();
  });
});
