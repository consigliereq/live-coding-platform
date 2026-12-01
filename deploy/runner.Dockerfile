# syntax=docker/dockerfile:1
# Runner управляет песочницами через Docker хоста (сокет монтируется в docker-compose.prod.yml).
FROM node:22-alpine
RUN apk add --no-cache docker-cli
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/runner/package.json apps/runner/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace @lcp/runner --include-workspace-root --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/runner apps/runner
WORKDIR /app/apps/runner
ENV NODE_ENV=production
CMD ["npx", "tsx", "src/index.ts"]
