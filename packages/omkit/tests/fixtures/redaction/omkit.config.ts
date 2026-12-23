// The canary's project config, copied next to the run by the test: one plugin, so the canary
// covers the plugin path too. No imports — it is loaded from a temp folder.
export default {
  plugins: [
    { name: "acme-ids", redact: (text: string) => text.replace(/ACME-\d{6}/g, "‹acme-id›") },
  ],
};
