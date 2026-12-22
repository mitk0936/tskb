// Preloaded into npm by the release om (om/oms/release.ts), to make npm believe it runs in a
// terminal. npm starts its browser one-time-password flow (print a link, wait until it is
// approved, retry with the token it hands back) only when stdin and stdout are TTYs. With
// --browser=false that flow reads nothing from the terminal, so it works fine with the piped
// output a run gives it; only the check stands in the way.
Object.defineProperty(process.stdin, "isTTY", { value: true });
Object.defineProperty(process.stdout, "isTTY", { value: true });
