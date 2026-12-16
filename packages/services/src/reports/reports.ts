import { strToU8, zipSync } from "fflate";
import type { AwsService } from "../aws/aws-service.ts";
import type { Channel, Platform } from "../guest/model.ts";

/** One file in a bug report's bundle, as the dialog lists it. */
export type ReportFile = { name: string; data: Uint8Array | string };

export type ReportResult =
  { kind: "sent"; id: string; keepDays: number } | { kind: "failed"; error: string };

export type Reports = {
  /** Opens a report with the person's line, then uploads its bundle straight to S3. */
  send(expected: string, files: readonly ReportFile[]): Promise<ReportResult>;
};

type Opened = {
  id: string;
  keepDays: number;
  upload: { url: string; fields: Record<string, string> };
};

/** The bundle as one zip: each file under its name. */
export function zipReport(files: readonly ReportFile[]): Uint8Array {
  return zipSync(
    Object.fromEntries(
      files.map((f) => [f.name, typeof f.data === "string" ? strToU8(f.data) : f.data]),
    ),
  );
}

export const bytesOf = (f: ReportFile) =>
  typeof f.data === "string" ? strToU8(f.data).length : f.data.length;

// Bug reports (HeyAnurAI/AnurService): POST /reports opens one and signs an upload; the zip then
// goes straight to S3, never through the API.
export function createReports(o: {
  aws: AwsService;
  channel: Channel;
  platform: Platform;
  appVersion: string;
  /** The computer's system, from the Mac and Windows app; the web map sends none. */
  os?: "mac" | "windows" | undefined;
  fetch?: typeof fetch;
}): Reports {
  const fetchFn = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return {
    async send(expected, files) {
      const res = await o.aws.send({
        method: "POST",
        path: "/reports",
        body: JSON.stringify({
          channel: o.channel,
          appVersion: o.appVersion,
          platform: o.platform,
          ...(o.os ? { os: o.os } : {}),
          expected: expected.trim().slice(0, 500),
          parts: files.map((f) => ({ name: f.name.slice(0, 64), bytes: bytesOf(f) })),
        }),
      });
      if (res.kind === "unreachable") return { kind: "failed", error: res.error };
      if (res.status !== 201) return { kind: "failed", error: `HTTP ${String(res.status)}` };
      const opened = JSON.parse(res.body) as Opened;
      const form = new FormData();
      for (const [k, v] of Object.entries(opened.upload.fields)) form.append(k, v);
      const zip = zipReport(files);
      form.append("file", new Blob([zip.slice().buffer], { type: "application/zip" }));
      try {
        const up = await fetchFn(opened.upload.url, { method: "POST", body: form });
        if (!up.ok) return { kind: "failed", error: `Upload: HTTP ${String(up.status)}` };
      } catch (e) {
        return { kind: "failed", error: e instanceof Error ? e.message : String(e) };
      }
      return { kind: "sent", id: opened.id, keepDays: opened.keepDays };
    },
  };
}
