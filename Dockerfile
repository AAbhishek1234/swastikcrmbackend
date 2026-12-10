FROM node:20-alpine
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ARG PORT=80
ENV PORT=$PORT
ENV NODE_ENV=production

EXPOSE 80

CMD ["npm", "start"]
