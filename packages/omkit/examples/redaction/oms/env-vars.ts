import { om } from "omkit";

// An env var whose name ends in _TOKEN, _SECRET, _PASSWORD, _ACCESS_KEY (and a few more) is a
// secret from the start of the run: wherever its value shows up, the record has
// ‹secret:NAME› instead.
//
//   DEMO_API_TOKEN=some-long-value npx omkit run env-vars
om("env-vars")
  .describe({ summary: "Logs an env var with a secret-looking name; the record masks it" })
  .run(async () => {
    const token = process.env.DEMO_API_TOKEN;
    if (!token) {
      console.log("set DEMO_API_TOKEN to see it masked");
      return { header: "none" };
    }
    console.log(`calling the API with Authorization: Bearer ${token}`);
    return { header: `Bearer ${token}` };
  });
