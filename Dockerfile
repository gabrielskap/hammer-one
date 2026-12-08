# Build unificado (Frontend + API) para deploy em contêiner único no Easypanel.
# Build na raiz do repositório: docker build -t hammer-one .

FROM node:22-alpine AS build
WORKDIR /app
ARG VITE_HAMMER_ENV_LABEL
ENV VITE_HAMMER_ENV_LABEL=$VITE_HAMMER_ENV_LABEL
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY server ./server
RUN npm run api:build && npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    HAMMER_HOST=0.0.0.0 \
    HAMMER_PORT=4301 \
    HAMMER_LOG_FORMAT=json \
    HAMMER_SERVE_STATIC=1 \
    HAMMER_TRUST_PROXY=1 \
    HAMMER_COOKIE_SECURE=1 \
    HAMMER_STORAGE_DIR=/var/lib/hammer-one/storage
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist ./server/dist
COPY server/migrations ./server/migrations
COPY server/package.json ./server/package.json
COPY --from=build /app/dist ./dist
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
    && chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /var/lib/hammer-one/storage \
    && chown -R node:node /var/lib/hammer-one
USER node
EXPOSE 4301
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${HAMMER_PORT:-4301}/api/health" || exit 1
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server/dist/server/src/main.js"]
