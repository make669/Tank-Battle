FROM node:20-alpine
WORKDIR /app
COPY package.json server.js index.html main.js project.json manifest.json ./
COPY src ./src
COPY frameworks/cocos2d-html5/CCBoot.js frameworks/cocos2d-html5/CCDebugger.js frameworks/cocos2d-html5/Base64Images.js frameworks/cocos2d-html5/moduleConfig.json ./frameworks/cocos2d-html5/
COPY frameworks/cocos2d-html5/licenses ./frameworks/cocos2d-html5/licenses
COPY frameworks/cocos2d-html5/cocos2d/core ./frameworks/cocos2d-html5/cocos2d/core
COPY frameworks/cocos2d-html5/cocos2d/kazmath ./frameworks/cocos2d-html5/cocos2d/kazmath
COPY frameworks/cocos2d-html5/cocos2d/shaders ./frameworks/cocos2d-html5/cocos2d/shaders
COPY frameworks/cocos2d-html5/cocos2d/shape-nodes ./frameworks/cocos2d-html5/cocos2d/shape-nodes
COPY frameworks/cocos2d-html5/cocos2d/actions ./frameworks/cocos2d-html5/cocos2d/actions
ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server.js"]
