FROM node:24.22.3-bookworm-slim
WORKDIR /app
COPY desktop/directory.mjs desktop/controller.mjs desktop/models.mjs desktop/providers.mjs desktop/chat.css desktop/mascot.png desktop/seal.png desktop/picker.css desktop/interface.js ./desktop/
COPY server ./server/
CMD ["node","server/main.ts"]
