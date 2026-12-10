import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it, vi } from "vitest";
import type { AwsService } from "../aws/aws-service.ts";
import { createReports, zipReport } from "./reports.ts";

const opened = {
  id: "R-ABCDEF",
  keepDays: 30,
  upload: { url: "https://bucket.s3.amazonaws.com/", fields: { key: "reports/R-ABCDEF.zip" } },
};
const sender = (status = 201) =>
  vi.fn<AwsService["send"]>(() =>
    Promise.resolve({ kind: "answered" as const, status, body: JSON.stringify(opened) }),
  );
const aws = (send = sender()): AwsService => ({
  identityId: () => Promise.resolve("us-east-1:x"),
  signEvents: () => Promise.resolve({}),
  send,
});

describe("bug reports", () => {
  it("opens a report with the line and the files' sizes, then uploads the zip to S3", async () => {
    const send = sender();
    const a = aws(send);
    const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    const r = createReports({
      aws: a,
      channel: "dev",
      platform: "web",
      appVersion: "1",
      fetch: fetchFn,
    });
    const out = await r.send("  The line should move  ", [{ name: "map.json", data: "{}" }]);
    expect(out).toEqual({ kind: "sent", id: "R-ABCDEF", keepDays: 30 });
    const body = JSON.parse(send.mock.calls[0]?.[0].body ?? "{}") as {
      expected: string;
      parts: unknown;
    };
    expect(body.expected).toBe("The line should move");
    expect(body.parts).toEqual([{ name: "map.json", bytes: 2 }]);
    // The web map has no system to send.
    expect(body).not.toHaveProperty("os");
    const form = fetchFn.mock.calls[0]?.[1]?.body as FormData;
    expect(form.get("key")).toBe("reports/R-ABCDEF.zip");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("sends the computer's system when the app gives one", async () => {
    const send = sender();
    const r = createReports({
      aws: aws(send),
      channel: "release",
      platform: "desktop",
      appVersion: "1",
      os: "windows",
      fetch: () => Promise.resolve(new Response(null, { status: 204 })),
    });
    await r.send("", []);
    expect(JSON.parse(send.mock.calls[0]?.[0].body ?? "{}")).toMatchObject({ os: "windows" });
  });

  it("says why when the API or the upload refuses", async () => {
    const r = createReports({
      aws: aws(sender(400)),
      channel: "dev",
      platform: "web",
      appVersion: "1",
    });
    expect(await r.send("", [])).toEqual({ kind: "failed", error: "HTTP 400" });
  });

  it("zips each file under its name", () => {
    const files = unzipSync(zipReport([{ name: "a.txt", data: "hi" }]));
    expect(strFromU8(files["a.txt"] ?? new Uint8Array())).toBe("hi");
  });
});
