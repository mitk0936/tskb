import { om } from "omkit";
import { helper } from "../lib/helper.ts";

// Imports a file the include does not list: discovery must not open it.
om("helped").run(async () => {
  helper();
});
