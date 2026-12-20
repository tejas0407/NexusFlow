FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY backend ./backend
COPY frontend ./frontend
ENV HOST=0.0.0.0
ENV PORT=4173
ENV NEXUSFLOW_DATA_FILE=/data/store.json
RUN mkdir /data
VOLUME ["/data"]
EXPOSE 4173
CMD ["node", "backend/server.js"]
