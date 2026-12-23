# Local-only WhatsApp bridge image. Never publish: Baileys brings in libsignal (GPL-3.0).
FROM node:24-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /bridge
COPY bridge/package.json bridge/package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-slim
ENV NODE_ENV=production
ENV HOME=/media
WORKDIR /app
COPY bridge/LICENSE bridge/NOTICE bridge/package.json ./
COPY bridge/allowed.js bridge/allowlist.js bridge/bridge.js bridge/ids.js bridge/inbox.js bridge/link.js bridge/server.js bridge/store.js ./
COPY --from=deps /bridge/node_modules ./node_modules
# Named volumes copy these owners and subfolders so the node user can write.
RUN mkdir -p /session /allowed /media/.hermes/document_cache /media/.hermes/image_cache /media/.hermes/audio_cache \
    && chown -R node:node /session /allowed /media
USER node
VOLUME ["/session", "/allowed", "/media"]
EXPOSE 3010
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3010/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "bridge.js", "--port", "3010", "--session", "/session", "--allowed", "/allowed/allowed-senders.json"]
