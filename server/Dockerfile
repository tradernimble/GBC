FROM node:20-alpine

WORKDIR /app

# Prisma's query engine needs OpenSSL on Alpine.
RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

RUN npm install && npx prisma generate

COPY . .

EXPOSE 4000

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
CMD ["node", "src/index.js"]
