import { om } from "omkit";

// A type error in the body: still listed, and reported by `omkit check` alone.
om("mistyped").run(async () => {
  const n: number = "not a number";
  void n;
});
