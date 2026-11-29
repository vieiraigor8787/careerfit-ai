import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["playwright", "playwright-core"],
  outputFileTracingIncludes: {
    "/api/base/import": [
      "./src/server/resume/*.mjs",
      "./node_modules/{unpdf,yauzl,@xmldom/xmldom,pend}/**/*",
    ],
  },
};

export default config;
