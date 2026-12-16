# Contexto de build e a raiz do hub/ (ver docker-compose.yml), nao a pasta
# api/ - a API precisa de db/schema.sql pra reaplicar o schema no boot, e nao
# ha motivo pra manter duas copias do mesmo ficheiro.
FROM node:20-alpine

WORKDIR /app

COPY api/package.json api/package-lock.json* ./
RUN npm install --omit=dev

COPY api/src ./src
COPY db/schema.sql ./db/schema.sql

RUN mkdir -p /app/media

ENV PORT=4000
EXPOSE 4000

CMD ["node", "src/server.js"]
