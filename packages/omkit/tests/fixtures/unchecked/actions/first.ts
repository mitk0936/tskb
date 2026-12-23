import { action } from "omkit";
import { second } from "./second.ts";

// Imports a file the include lists after this one. TypeScript would load second.ts first;
// discovery keeps the include order.
export const first = action("first").run(async () => {
  await second().result;
});
