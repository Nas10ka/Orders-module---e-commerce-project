FROM node:24-bookworm
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci
RUN npx playwright install --with-deps chromium
COPY . .
RUN npm run build
