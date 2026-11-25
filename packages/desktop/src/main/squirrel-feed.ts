import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

type Feed = { url: string; headers?: Record<string, string> };

/**
 * One local address for the Mac installer (Squirrel.Mac) all run long. Each new
 * address restarts its state, and a restarted one deletes the update it holds.
 */
export async function keepOneFeed(
  installer: { setFeedURL: (feed: Feed) => void },
  fetchFeed: typeof fetch = fetch,
): Promise<void> {
  const secret = `/${randomBytes(24).toString("hex")}`;
  let target: Feed | null = null;
  const server = createServer((request, response) => {
    if (!target || request.url !== secret) {
      response.writeHead(404).end();
      return;
    }
    void fetchFeed(target.url, { headers: target.headers ?? {} })
      .then(async (from) => {
        const body = await from.text();
        response.writeHead(from.status, { "Content-Type": "application/json" }).end(body);
      })
      .catch(() => {
        response.writeHead(502).end();
      });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  server.unref();
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No port for the update feed");
  const url = `http://127.0.0.1:${String(address.port)}${secret}`;

  const point = installer.setFeedURL.bind(installer);
  installer.setFeedURL = (feed) => {
    const first = target === null;
    target = feed;
    if (first) point({ url, headers: { "Cache-Control": "no-cache" } });
  };
}
