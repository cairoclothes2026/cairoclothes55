import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: [{
      find: /^@\/lib\/campaign-provider$/,
      replacement: fileURLToPath(new URL("./ops/silk-19/campaign-provider.js", import.meta.url)),
    }],
  },
  // Only the Workers entry point serves /images/cc-grid-*.
  define: { __CC_GRID__: "true" },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
