# Golden Permit: one service that serves the built app and the API.
# Not built in CI yet (no container runtime where this was written): the steps match `npm ci`, a backend-mode
# build and `npx tsx server/index.ts` with GP_STATIC_DIR, which were run end to end locally.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Backend mode: the app talks to /api on the same origin
RUN VITE_BACKEND=1 npx vite build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 GP_STATIC_DIR=/app/dist GP_DATA_DIR=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json tsconfig*.json ./
COPY server ./server
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "tsx", "server/index.ts"]
