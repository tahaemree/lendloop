import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "convex",
          environment: "edge-runtime",
          include: ["convex/**/*.test.ts"],
          server: {
            deps: {
              inline: ["convex-test"],
            },
          },
        },
      },
      {
        test: {
          name: "frontend",
          environment: "jsdom",
          include: ["src/**/*.test.tsx", "src/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "n8n",
          environment: "node",
          include: ["n8n/**/*.test.ts"],
        },
      },
    ],
  },
});
