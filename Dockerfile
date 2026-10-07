FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ git ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
RUN mkdir -p cache utils/data scripts/cmds/cache scripts/cmds/tmp && chown -R node:node /app
USER node
EXPOSE 7030
CMD ["npm", "start"]
