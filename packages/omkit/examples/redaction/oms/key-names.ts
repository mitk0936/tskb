import { om } from "omkit";

// Values under keys like password, token, authorization or cookie are masked whole, as
// ‹redacted:key›, in snapshots, args, return values and JSON files in the run folder (a HAR
// file's authorization header included). omkit.config.ts adds `sessionId` to those keys, and its
// `acme-ids` plugin masks customer ids.
//
//   npx omkit run key-names
om("key-names")
  .describe({ summary: "Snapshots a record with secret-looking keys" })
  .run(async ({ snapshot }) => {
    const user = {
      name: "ada",
      customer: "ACME-482913",
      password: ["correct", "horse", "battery"].join("-"),
      sessionId: `s-${Date.now()}`,
    };
    await snapshot("user", user);
    console.log(`signed in customer ${user.customer}`);
    return user;
  });
