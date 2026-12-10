export type AuthErrorKey =
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "rateLimit"
  | "emailRateLimit"
  | "invalidEmail"
  | "emailTaken"
  | "weakPassword"
  | "samePassword"
  | "signupDisabled"
  | "blocked"
  | "linkExpired"
  | "confirmFailed"
  | "googleFailed"
  | "network"
  | "generic";

// https://supabase.com/docs/guides/auth/debugging/error-codes
const keysByCode: Record<string, AuthErrorKey> = {
  invalid_credentials: "invalidCredentials",
  email_not_confirmed: "emailNotConfirmed",
  over_request_rate_limit: "rateLimit",
  over_email_send_rate_limit: "emailRateLimit",
  email_address_invalid: "invalidEmail",
  email_address_not_authorized: "invalidEmail",
  validation_failed: "invalidEmail",
  email_exists: "emailTaken",
  user_already_exists: "emailTaken",
  weak_password: "weakPassword",
  same_password: "samePassword",
  signup_disabled: "signupDisabled",
  email_provider_disabled: "signupDisabled",
  user_banned: "blocked",
  otp_expired: "linkExpired",
  session_not_found: "linkExpired",
  session_expired: "linkExpired",
};

type AuthErrorLike = { name?: string; code?: string; status?: number };

/** The key of a translated message. The original error text is never shown. */
export function toAuthErrorKey({ name, code, status }: AuthErrorLike): AuthErrorKey {
  if (code && Object.hasOwn(keysByCode, code)) return keysByCode[code];
  if (status === 429) return "rateLimit";
  if (name === "AuthSessionMissingError") return "linkExpired";
  if (name === "AuthRetryableFetchError" && !status) return "network";
  return "generic";
}
