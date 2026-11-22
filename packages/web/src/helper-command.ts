/** The helper pairs with one address, so a hosted page names its own. */
export const helperCommand = (origin: string): string =>
  origin === "http://localhost:4390" ? "pnpm map:helper" : `ANUR_MAP_URL=${origin} pnpm map:helper`;
