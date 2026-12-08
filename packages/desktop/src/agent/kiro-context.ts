/**
 * Kiro's own report of how full its context is. It doesn't send ACP's
 * `usage_update`: it sends a `session_info_update` whose `_meta.kiro` carries
 * the share of the window in use and the tokens of each part (tools, prompts,
 * replies, files). The ring beside the message box needs tokens and a window, so:
 * the tokens are the parts added up, and the window is what that share implies,
 * taken as a window size models have when it is close to one (the share comes
 * rounded to a tenth of a percent, so the sum alone gives "1.13M").
 */
const WINDOWS = [128_000, 200_000, 256_000, 400_000, 1_000_000, 2_000_000];

export function kiroContext(update: unknown): { used: number; size: number } | null {
  const kiro = (update as { _meta?: { kiro?: Record<string, unknown> } } | null)?._meta?.kiro;
  const share = (kiro?.contextUsage as { usagePercentage?: unknown } | undefined)?.usagePercentage;
  const parts = kiro?.breakdown;
  if (typeof share !== "number" || share <= 0 || typeof parts !== "object" || parts === null)
    return null;
  const used = Object.values(parts as Record<string, unknown>).reduce<number>((sum, p) => {
    const tokens = (p as { tokens?: unknown } | null)?.tokens;
    return typeof tokens === "number" ? sum + tokens : sum;
  }, 0);
  if (used <= 0) return null;
  const implied = used / (share / 100);
  const near = WINDOWS.find((w) => Math.abs(implied - w) / w <= 0.2);
  return { used, size: near ?? Math.round(implied / 1000) * 1000 };
}
