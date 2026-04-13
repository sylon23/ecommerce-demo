FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js instrument.js app-metrics.js logger.js ./
COPY public ./public
EXPOSE 4000
CMD ["node", "--require", "./instrument.js", "server.js"]
