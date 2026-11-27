import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: {
    "/api/base/import": [
      "./src/server/resume/*.mjs",
      "./node_modules/{unpdf,yauzl,@xmldom/xmldom,pend}/**/*",
    ],
  },
};

export default config;
