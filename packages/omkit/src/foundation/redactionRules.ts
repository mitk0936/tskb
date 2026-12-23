/** A token format the pattern layer masks: a match becomes `‹redacted:pattern:NAME›`. */
export interface PatternRule {
  name: string;
  pattern: RegExp;
}

/**
 * Object keys whose values are masked whatever they hold. Compared after lowercasing and
 * dropping `-` and `_`, so `Set-Cookie`, `ACCESS_TOKEN` and `clientSecret` all match.
 * `cookies` is here because a HAR file carries cookie values in a `cookies` list as well as in
 * the `cookie` header.
 */
export const DEFAULT_KEYS: readonly string[] = [
  "authorization",
  "cookie",
  "cookies",
  "set-cookie",
  "password",
  "passwd",
  "secret",
  "token",
  "api_key",
  "access_token",
  "refresh_token",
  "client_secret",
  "private_key",
  "x-api-key",
  "x-auth-token",
  "proxy-authorization",
];

/**
 * Formats that are tokens wherever they appear — the backup for values nobody registered.
 * Each needs a distinctive prefix and a length, so hashes, commit SHAs and UUIDs never match.
 * Order matters: `anthropic-key` must run before the broader `openai-key`. No class may match
 * `‹`, so a placeholder is never matched again.
 */
export const DEFAULT_PATTERNS: readonly PatternRule[] = [
  {
    name: "github-token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g,
  },
  { name: "npm-token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { name: "anthropic-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: "openai-key", pattern: /\bsk-(?!ant-)(?:[a-z]+-)?[A-Za-z0-9_-]{20,}/g },
  { name: "aws-access-key-id", pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { name: "slack-token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { name: "google-api-key", pattern: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g },
  { name: "stripe-live-key", pattern: /\b(?:sk|rk)_live_[0-9A-Za-z]{24,}/g },
  {
    name: "jwt",
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  },
  {
    name: "pem-private-key",
    pattern:
      /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z]+ )*PRIVATE KEY-----/g,
  },
  // Only the password: `https://bob:‹…›@host`. The user name and host stay readable.
  { name: "url-credentials", pattern: /(?<=[a-z][a-z0-9+.-]*:\/\/[^/\s:@‹]+:)[^/\s@‹]+(?=@)/gi },
];
