FROM node:22-alpine

WORKDIR /app
COPY server.mjs ./server.mjs

EXPOSE 4000
USER node
CMD ["node", "server.mjs"]
