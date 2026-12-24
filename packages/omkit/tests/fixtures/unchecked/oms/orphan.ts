import { om } from "omkit";
import { gone } from "../lib/missing.ts";

// Imports a file that does not exist. Listing reads syntax only, so this om is still listed;
// `omkit check` is what reports the missing module.
om("orphan").run(async () => {
  gone();
});
