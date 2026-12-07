# The server image. Build it from the repository root:
#   docker build -f deploy/Dockerfile -t mdxnew .

# Stage 1: build the dashboard (needs development tools).
FROM node:26-bookworm-slim AS build
WORKDIR /app
# python3, make and g++ are only used if a native package has no ready-made binary.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@12.15.0
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @mdxnew/studio run build

# Stage 2: the same install again, without the development tools.
FROM node:26-bookworm-slim AS production
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@12.15.0
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
# The server runs as an unprivileged user, so every file must be readable by it, whatever
# permissions the files had on the machine that built the image.
RUN chmod -R a+rX /app
RUN pnpm install --frozen-lockfile --prod
COPY --from=build /app/apps/studio/dist ./apps/studio/dist

# Stage 3: what actually runs.
FROM node:26-bookworm-slim
# git is needed when the server pulls and builds a repository itself.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=production /app ./
# The licence travels with the software.
COPY --chmod=644 LICENSE NOTICE ./
# Makes `docs` available inside the container, for example `docs backup /data/backups/today`.
RUN ln -s /app/apps/cli/bin/docs.js /usr/local/bin/docs && chmod +x /app/apps/cli/bin/docs.js \
  && mkdir -p /data && chown node:node /data
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["docs", "serve"]
