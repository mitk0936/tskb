import { om } from "omkit";

// A value nobody registered, but shaped like a known token (GitHub, npm, AWS, Slack, a JWT, a
// private key, a password in a URL, …), is masked by its format as ‹redacted:pattern:RULE›, and
// the report says so. Strict mode makes that a failure, for CI:
//
//   npx omkit run patterns-strict                      # passes, with a banner in the report
//   OMKIT_REDACT=strict npx omkit run patterns-strict  # fails: register the value instead
om("patterns-strict")
  .describe({ summary: "Prints an unregistered GitHub-shaped token" })
  .run(async () => {
    // Put together at runtime, so the source never holds a whole token-shaped string.
    const token = ["ghp", "_", "Abc123".repeat(6)].join("");
    console.log(`found ${token} in the build output`);
    return { found: token };
  });
