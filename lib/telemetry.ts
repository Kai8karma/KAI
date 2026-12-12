import "server-only";

/**
 * Optional free-tier integrations. All are no-ops until their env var is set, so
 * nothing paid (or even signed up) is required to run KAI.
 *
 * TODO(posthog): send `event` to PostHog capture API when POSTHOG_KEY is set.
 * TODO(sentry):  report `error` to Sentry when SENTRY_DSN is set (@sentry/nextjs).
 * TODO(resend):  weekly digest email via Resend when RESEND_API_KEY is set — opt-in, never auto-send to third parties.
 */
export const integrations = {
  posthog: Boolean(process.env.POSTHOG_KEY),
  sentry: Boolean(process.env.SENTRY_DSN),
  resend: Boolean(process.env.RESEND_API_KEY),
};

export function track(_event: string, _props: Record<string, unknown> = {}): void {
  // Stub — see TODO(posthog). Never include prompt text or emails in props.
}

export function reportError(error: unknown): void {
  if (!integrations.sentry) return;
  // Stub — see TODO(sentry).
  console.error(error);
}
