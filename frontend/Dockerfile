# STAGE 1: Build
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# We will run the build command later when code exists
# For now, we just keep the container alive
CMD ["npm", "run", "dev"]

# STAGE 2: Development (Target used in docker-compose.yml)
FROM node:22-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]