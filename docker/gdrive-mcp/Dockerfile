# Server MCP Google Drive (piotr-agier/google-drive-mcp) cho tool `mcp__drive__*` của agent.
#
# Upstream không publish image, Dockerfile của họ lại cần `dist/` build sẵn → tự build từ source.
# Ghim CẢ tag lẫn commit: tag dời được, commit thì không — đổi phiên bản là đổi hai ARG cùng lúc.
#
# `--ignore-scripts`: không chạy lifecycle script của dependency bên thứ ba lúc install.

FROM node:20-slim AS build
ARG GDRIVE_MCP_REF=v2.13.0
ARG GDRIVE_MCP_COMMIT=9509fb8bba8ad15f7cdb79a54dbd850c13eb058b
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 --branch "${GDRIVE_MCP_REF}" https://github.com/piotr-agier/google-drive-mcp . \
  && test "$(git rev-parse HEAD)" = "${GDRIVE_MCP_COMMIT}"
RUN npm ci --ignore-scripts \
  && node scripts/build.js \
  && npm prune --omit=dev --ignore-scripts

FROM node:20-slim
WORKDIR /app
COPY --from=build /src/package.json ./
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/dist ./dist
ENV NODE_ENV=production \
  MCP_TRANSPORT=http \
  MCP_HTTP_HOST=0.0.0.0 \
  MCP_HTTP_PORT=3100 \
  GOOGLE_APPLICATION_CREDENTIALS=/secrets/gdrive-sa.json \
  GOOGLE_DRIVE_MCP_SCOPES=drive.readonly
USER node
EXPOSE 3100
ENTRYPOINT ["node", "dist/index.js"]
