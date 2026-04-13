FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js instrument.js app-metrics.js logger.js ./
EXPOSE 3002
CMD ["node", "--require", "./instrument.js", "server.js"]
