FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application files
COPY app.js ./
COPY auth.js ./
COPY generate-token.js ./
COPY ipWhitelist.js ./
COPY logger.js ./

# Create logs directory
RUN mkdir -p /app/logs

# Expose the port
EXPOSE 7700

# Start the application
CMD ["node", "app.js"]
