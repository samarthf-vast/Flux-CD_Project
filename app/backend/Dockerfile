FROM node:20-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js ./

# Run as non-root user (built into node image)
USER node

EXPOSE 5000
CMD ["node", "server.js"]
