FROM node:22-slim
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
ENV NODE_ENV=production DATABASE_FILE=/data/pt.db
VOLUME /data
EXPOSE 3000
CMD ["node", "server.js"]
