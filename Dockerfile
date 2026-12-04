# ---- Etapa 1: build do front-end (React + Tailwind) ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Etapa 2: imagem final, só com o necessário para rodar ----
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js auth.js ./
COPY --from=build /app/dist ./dist

# PDFs e anotações ficam em DATA_DIR (monte um Volume do Railway aqui)
ENV DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.js"]
