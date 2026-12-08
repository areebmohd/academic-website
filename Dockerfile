FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p uploads db backups

EXPOSE 3000

CMD ["sh", "-c", "npm run migrate && npm start"]
