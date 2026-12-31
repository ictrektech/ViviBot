FROM node:24.22.3-bookworm-slim
WORKDIR /app
COPY desktop/mcp.mjs desktop/apps.mjs desktop/butler.mjs desktop/directory.mjs desktop/controller.mjs desktop/models.mjs desktop/providers.mjs desktop/chat.css desktop/mascot.png desktop/seal.png desktop/picker.css desktop/interface.js desktop/conversation-picker.js desktop/openbot-sidebar.js desktop/OpenBot-LICENSE.txt ./desktop/
COPY server ./server/
CMD ["node","server/main.ts"]
