FROM node:25-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# Fail the build if the catalog breaks the spec floor.
RUN node scripts/validate.js
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA NODE_ENV=production DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider "http://localhost:${PORT:-3000}/healthz" || exit 1
CMD ["node", "server.js"]
