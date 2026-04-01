# ==========================================
# STAGE 1: Base (OS Dependencies)
# ==========================================
FROM node:22-alpine AS base

# Install dependencies required for native modules (e.g., bcrypt, sharp)
# python3, make, and g++ are often needed for node-gyp builds
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Copy package files first to leverage Docker layer caching
COPY package*.json ./

# ==========================================
# STAGE 2: Development (Local Dev)
# ==========================================
FROM base AS development

# Install ALL dependencies (including devDependencies like TypeScript)
RUN npm ci

# Copy source code
COPY . .

# Generate Prisma Client (Schema-First requirement)
# We use 'npx' here to ensure we use the local prisma binary
RUN npx prisma generate

# Expose the API port
EXPOSE 3000

# Start in development mode (matches package.json script)
CMD ["npm", "run", "dev"]

# ==========================================
# STAGE 3: Build (Compile TypeScript)
# ==========================================
FROM base AS build

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Generate Prisma Client
RUN npx prisma generate

# Compile TypeScript to JavaScript (dist/ folder)
RUN npm run build

# Prune devDependencies to prepare for production copy
RUN npm prune --production

# ==========================================
# STAGE 4: Production (Runtime)
# ==========================================
FROM node:22-alpine AS production

WORKDIR /app

# Security: Create a non-root user/group
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Copy only necessary files from build stage
# 1. Production node_modules (clean, no dev deps)
COPY --from=build /app/node_modules ./node_modules
# 2. Compiled JavaScript code
COPY --from=build /app/dist ./dist
# 3. Package.json (for scripts/metadata)
COPY --from=build /app/package*.json ./
# 4. Prisma Schema (required for runtime client)
COPY --from=build /app/prisma ./prisma

# Set ownership to non-root user
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Expose API port
EXPOSE 3000

# Health check for production orchestration
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Start the application
CMD ["node", "dist/index.js"]


## Notes: line RUN npx prisma generate. This connects to our Schema-First principle. The application will fail to build if the Prisma schema is invalid or missing, ensuring we never deploy broken data models
#This file defines the environment for our Node.js 22 LTS backend. It uses a Multi-Stage Build strategy, which is the industry standard for production-grade applications.
    #Why this structure?
#Optimization: It separates the "Build" environment (heavy, contains TypeScript compiler) from the "Production" environment (lightweight, runs compiled JS).
#Security: It creates a dedicated non-root user (nodejs) so that if the application is compromised, the attacker does not have root access to the container.
#Consistency: The development stage ensures every engineer on the team runs the exact same OS-level dependencies.