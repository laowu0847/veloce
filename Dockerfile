FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.mjs seed.mjs integrations.mjs auth.mjs workspace-store.mjs operations.mjs instagram-onboarding.mjs instagram-ads.mjs ./
COPY public ./public
RUN mkdir .local && chown node:node .local
USER node
CMD ["node", "server.mjs"]

