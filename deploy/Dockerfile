# Imagem da API do Hammer One. A interface é servida pelo Caddy (deploy/Caddyfile) a partir de dist/.
# Build na raiz do repositório:  docker build -f deploy/Dockerfile -t hammer-one-api .

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY server ./server
RUN npm run api:build && VITE_HAMMER_PILOT=1 npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production HAMMER_PILOT_HOST=0.0.0.0 HAMMER_PILOT_PORT=4301 HAMMER_LOG_FORMAT=json
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist ./server/dist
COPY server/migrations ./server/migrations
COPY server/package.json ./server/package.json
COPY --from=build /app/dist ./dist
# Anexos ficam fora da imagem, num volume montado aqui (inclua-o na rotina de backup).
ENV HAMMER_STORAGE_DIR=/var/lib/hammer-one/storage
RUN mkdir -p /var/lib/hammer-one/storage && chown -R node:node /var/lib/hammer-one
USER node
EXPOSE 4301
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4301/api/pilot/health || exit 1
# As verificações de produção (TLS do banco, cookie seguro) ativam sozinhas quando o banco é hammer_one_producao.
CMD ["node", "server/dist/server/src/main.js"]
