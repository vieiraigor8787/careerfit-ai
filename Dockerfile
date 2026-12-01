FROM node:24.22.3-bookworm-slim AS node-runtime

FROM mcr.microsoft.com/playwright:v1.65.1-noble AS build
COPY --from=node-runtime /usr/local/ /usr/local/
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY next.config.ts tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM mcr.microsoft.com/playwright:v1.65.1-noble
COPY --from=node-runtime /usr/local/ /usr/local/
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=10000
RUN apt-get update && apt-get install -y --no-install-recommends fonts-crosextra-carlito \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build --chown=pwuser:pwuser /app/package.json ./
COPY --from=build --chown=pwuser:pwuser /app/.next ./.next
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/src/server/resume/*.mjs ./src/server/resume/

USER pwuser
EXPOSE 10000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
