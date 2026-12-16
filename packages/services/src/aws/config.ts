/** Where Anur's backend lives (HeyAnurAI/AnurService): the aws-anur account, us-east-1. */
export type AwsConfig = {
  readonly region: string;
  /** The Cognito identity pool that hands out guest credentials. */
  readonly identityPoolId: string;
  /** The guest API: every call is signed with those credentials. */
  readonly guestApiUrl: string;
  /** AnurService's AppSync Events API (RealtimeStack): its HTTP and realtime hosts. */
  readonly eventsHttpHost: string;
  readonly eventsRealtimeHost: string;
};

// The web map's Content Security Policy (packages/web/index.html) names these hosts, and the bug
// reports bucket (AnurService's ReportsStack): change them together.
export const AWS_CONFIG: AwsConfig = {
  region: "us-east-1",
  identityPoolId: "us-east-1:8ac9264e-5202-4667-8253-0d1910ef3459",
  guestApiUrl: "https://api.heyanur.ai/guest",
  // AnurService's RealtimeStack outputs, deployed 2026-12-09.
  eventsHttpHost: "527s57lsd5ezpemxrmdk3w6vjq.appsync-api.us-east-1.amazonaws.com",
  eventsRealtimeHost: "527s57lsd5ezpemxrmdk3w6vjq.appsync-realtime-api.us-east-1.amazonaws.com",
};
