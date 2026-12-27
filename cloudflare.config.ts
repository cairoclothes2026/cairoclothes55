import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "cairo-clothes-web",
    entrypoint: "./ops/silk-19/cc-protected.js",
    domains: [{ hostname: "cairoclothes.com", production: true, previews: false }],
    compatibilityDate: "2026-11-05",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      PHOTO_ALERTS: bindings.kv({ id: "687fdd65e38940f2aaf9bc024645444e" }),
      PHOTO_JOBS: bindings.queue<{ id: string }>({ name: "cairo-clothes-photos-v1" }),
      CC_PERF: bindings.analyticsEngineDataset({ name: "cc_performance_v1" }),
    },
  }),
});
