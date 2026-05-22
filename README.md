# MariaDB Replica Webhook

A Node.js webhook server for managing MariaDB replication, allowing dynamic promotion of replicas to master and demotion of masters to replicas through REST API endpoints. Built with Express, JWT authentication, and IP whitelisting.

## Features

- **🔼 Database Promotion**: Convert a replica to primary/master with a single API call
- **🔽 Database Demotion**: Convert a master to replica and point it to a new master
- **📊 Node Status Monitoring**: Query the current replication status of any node
- **🔐 JWT Authentication**: Secure endpoints with configurable token expiration (5m, 24h, 7d, never, etc.)
- **🛡️ IP Whitelisting**: Optional IP whitelist to restrict API access
- **📝 Request Logging**: Comprehensive request and error logging with daily log rotation
- **🔒 Sensitive Data Redaction**: Passwords and tokens are automatically redacted from logs
- **🐳 Docker Support**: Ready-to-use Docker and Docker Compose configuration
- **⚙️ Configurable**: All settings via environment variables
- **🚀 Production Ready**: Built for reliability with error handling and state management

## Prerequisites

### For Normal (Non-Docker) Setup

- **Node.js** 18+ (LTS recommended)
- **npm** 8+ or higher
- **MariaDB** 10.5+ (local or remote)
- Git (for cloning the repository)

### For Docker Setup

- **Docker** 20.10+
- **Docker Compose** 2.0+

## Quick Start

### Docker Setup (Recommended)

```bash
# Clone repository
git clone <repository-url>
cd mariadb-replica-webhook

# Start with Docker Compose
docker compose up -d

# Verify it's running
curl http://localhost:7700/admin/db/node-status \
  -H "Authorization: Bearer <your-token>"
```

See [DOCKER.md](DOCKER.md) for detailed Docker setup and configuration.

### Normal Setup

```bash
# Clone repository
git clone <repository-url>
cd mariadb-replica-webhook

# Install dependencies
npm install

# Create environment file
cp .env.example .env

# Edit .env with your MariaDB connection details
nano .env

# Start with Node.js
node app.js

# Or use PM2 for production
npm install -g pm2
pm2 start app.js --name mariadb-webhook
pm2 save
pm2 startup
```

## Configuration

### Environment Variables

Create a `.env` file in the project root with the following variables:

```bash
# Application
NODE_ENV=production          # development or production
PORT=7700                    # Port to listen on

# Database Connection
DB_HOST=127.0.0.1           # MariaDB host
DB_PORT=3306                # MariaDB port
DB_USER=node_user           # Database user
DB_PASS=your_password       # Database password

# JWT Configuration
JWT_SECRET=supersecretkey   # Secret for signing tokens
JWT_EXPIRES_IN=5m           # Default token expiration

# System Configuration
MY_CNF_PATH=/etc/mysql/my.cnf   # Path to MariaDB config
DB_SERVICE=mariadb              # MariaDB service name (for systemctl)

# Logging
LOG_DIR=./logs              # Directory for log files

# IP Whitelist
IP_WHITELIST_ENABLED=true   # Enable/disable IP filtering
IP_WHITELIST_IPS=127.0.0.1,::1,192.168.1.100  # Comma-separated IPs
```

#### Configuration Examples

**For Docker with host MariaDB:**
```bash
DB_HOST=host.docker.internal
DB_PORT=3306
```

**For Docker with MariaDB container:**
```bash
DB_HOST=mariadb  # Internal hostname
DB_PORT=3306
```

**For Remote MariaDB:**
```bash
DB_HOST=db.example.com
DB_PORT=3306
```

## Usage

### API Endpoints

All endpoints (except health check) require JWT authentication via the `Authorization: Bearer <token>` header.

#### 1. Get Node Status

Get the current replication status of the node.

```bash
curl -X GET http://localhost:7700/admin/db/node-status \
  -H "Authorization: Bearer <token>"
```

**Response (Replica):**
```json
{
  "success": true,
  "Slave_IO_State": "Waiting for master to send event",
  "Slave_IO_Running": "Yes",
  "Slave_SQL_Running": "Yes",
  "Seconds_Behind_Master": 0,
  "Master_Host": "192.168.1.50",
  "Master_Port": 3306,
  "Master_User": "repl_user"
}
```

**Response (Master):**
```json
{
  "success": true,
  "File": "mariadb-bin.000001",
  "Position": 12345,
  "Binlog_Do_DB": "",
  "Binlog_Ignore_DB": "",
  "Executed_Gtid_Set": "0-1-100"
}
```

#### 2. Promote Replica to Master

Convert a replica to a primary/master node. This endpoint will:
- Stop the replication slave
- Reset the slave configuration
- Enable write operations on the database

```bash
curl -X POST http://localhost:7700/admin/db/promote \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json"
```

**Response:**
```json
{
  "success": true,
  "status": {
    "File": "mariadb-bin.000001",
    "Position": 98765,
    "Binlog_Do_DB": "",
    "Binlog_Ignore_DB": "",
    "Executed_Gtid_Set": "0-1-200"
  }
}
```

**Errors:**
- Node is already a master: `{"success": true, "message": "Already primary"}`
- Node is not a replica: `{"error": "Node is not a replica (no SLAVE STATUS)"}`

#### 3. Demote Master to Replica

Convert a master to a replica and point it to a new master.

```bash
curl -X POST http://localhost:7700/admin/db/demote \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "new_master_host": "192.168.1.60",
    "new_master_port": 3306,
    "new_master_user": "repl_user",
    "new_master_password": "repl_password",
    "master_gtid_position": "current_pos"
  }'
```

**Parameters:**
- `new_master_host` (required): Hostname/IP of the new master
- `new_master_port` (optional): Port of the new master (default: 3306)
- `new_master_user` (required): Replication user on new master
- `new_master_password` (required): Replication user password
- `master_gtid_position` (optional): GTID position (default: current_pos)

**Response:**
```json
{
  "success": true,
  "status": {
    "Slave_IO_State": "Waiting for master to send event",
    "Slave_IO_Running": "Yes",
    "Slave_SQL_Running": "Yes",
    "Master_Host": "192.168.1.60",
    "Master_Port": 3306
  }
}
```

## Token Generation

### Generate Tokens

Generate JWT tokens with various expiration options:

**Default 5-minute expiration:**
```bash
node generate-token
```

**Custom expiration times:**
```bash
node generate-token 24h      # 24 hours
node generate-token 7d       # 7 days
node generate-token 1h       # 1 hour
```

**Non-expiring tokens:**
```bash
node generate-token never
# or
node generate-token none
```

**In Docker:**
```bash
# Default expiration
docker compose exec app node generate-token

# Custom expiration
docker compose exec app node generate-token 24h

# Non-expiring
docker compose exec app node generate-token never
```

The token output will look like:
```
Token (expires in 5m):

eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYWRtaW4iLCJpYXQiOjE2NDc2NzE0ODIsImV4cCI6MTY0NzY3MTc4Mn0.6vwEVk_qZmDwkxqr...
```

Use this token in the `Authorization: Bearer <token>` header for API requests.

## System Permissions

### For Systemctl Access

If the app needs to restart MariaDB via `systemctl`, you'll need to grant sudo permissions:

```bash
# Edit sudoers file
sudo visudo

# Add this line (replace 'nodeuser' with actual app user)
nodeuser ALL=(ALL) NOPASSWD: /bin/systemctl restart mariadb
```

**Docker Note:** If running in Docker, systemctl commands won't work. The app is designed to manage replication at the database level without requiring system restart in most cases.

## Production Deployment

### Using PM2

```bash
# Install PM2 globally
npm install -g pm2

# Start the application
pm2 start app.js --name mariadb-webhook

# Save PM2 configuration
pm2 save

# Enable PM2 startup on system boot
pm2 startup

# Monitor
pm2 log mariadb-webhook
pm2 status
```

### Using Docker Compose

For production Docker deployment, refer to the [DOCKER.md](DOCKER.md) file which includes:
- Security best practices
- Resource limits
- Health checks
- Logging configuration
- Backup strategies

### Using Systemd Service

Create `/etc/systemd/system/mariadb-webhook.service`:

```ini
[Unit]
Description=MariaDB Replica Webhook
After=network.target

[Service]
Type=simple
User=nodeuser
WorkingDirectory=/path/to/mariadb-replica-webhook
ExecStart=/usr/bin/node app.js
Restart=on-failure
RestartSec=10

# Environment
EnvironmentFile=/path/to/mariadb-replica-webhook/.env

# Logging
StandardOutput=journal
StandardError=journal
SyslogIdentifier=mariadb-webhook

[Install]
WantedBy=multi-user.target
```

Enable and start:
```bash
sudo systemctl enable mariadb-webhook
sudo systemctl start mariadb-webhook
sudo systemctl status mariadb-webhook
```

## Logging

### Log Output

All requests and errors are logged to both stdout and log files:

**Log Location:** `./logs/YYYY-MM-DD.log` (daily rotation)

**Log Format:** JSON with timestamps
```json
{
  "level": 30,
  "time": "2026-05-18 10:30:45",
  "pid": 1234,
  "hostname": "server-name",
  "ip": "192.168.1.100",
  "method": "POST",
  "endpoint": "/admin/db/promote",
  "msg": "Request received"
}
```

### Sensitive Data Redaction

The following fields are automatically redacted from logs:
- `password`
- `new_master_password`
- `token`
- `secret`
- `api_key`
- `apiKey`

Example: `"db_pass": "***REDACTED***"`

## Troubleshooting

### Connection Refused

**Problem:** Cannot connect to the application

**Solutions:**
- Verify the port is correct: `curl http://localhost:7700`
- Check if the app is running: `ps aux | grep node`
- Verify firewall isn't blocking the port
- Check Docker container logs: `docker logs mariadb-webhook-app`

### Database Connection Error

**Problem:** `Error: connect ECONNREFUSED`

**Solutions:**
- Verify MariaDB is running: `mysql -u root -p`
- Check `DB_HOST` and `DB_PORT` in `.env`
- For Docker, use `host.docker.internal` on Linux/Mac or check host.docker.internal
- Verify database user exists: `SELECT user FROM mysql.user;`
- Check user has replication privileges: `SHOW GRANTS FOR 'node_user'@'localhost';`

### Authentication Error

**Problem:** `{"error": "Missing token"}` or `{"error": "Invalid or expired token"}`

**Solutions:**
- Generate a new token: `node generate-token`
- Verify token format: `Authorization: Bearer <token>` (with space)
- Check `JWT_SECRET` matches on token generation and app startup
- Verify token hasn't expired
- Check server time is synchronized

### IP Whitelist Blocked

**Problem:** `403 Forbidden` from allowed IP

**Solutions:**
- Verify IP whitelist is correct: Check `.env` IP_WHITELIST_IPS
- Disable whitelist for testing: `IP_WHITELIST_ENABLED=false`
- Check request IP: Look in logs under `ip` field
- For proxies, use `X-Forwarded-For` header

### Replication Status Issues

**Problem:** Promotion/demotion fails

**Solutions:**
- Check replication status: `SHOW SLAVE STATUS\G`
- Verify node is in correct state (replica for promote, master for demote)
- Check binlog is enabled on master: `SHOW VARIABLES LIKE 'log_bin';`
- Verify GTID is enabled if using GTID mode
- Check binary log formats match across nodes

## Development

### Project Structure

```
.
├── app.js                      # Main application
├── auth.js                     # JWT authentication middleware
├── ipWhitelist.js             # IP whitelist middleware
├── logger.js                   # Logging configuration
├── generate-token.js          # Token generation utility
├── package.json               # Dependencies
├── .env.example               # Environment variables template
├── Dockerfile                 # Docker image definition
├── docker-compose.yml         # Docker Compose configuration
├── .dockerignore              # Docker ignore rules
├── DOCKER.md                  # Docker documentation
└── README.md                  # This file
```

### Installing Dependencies

```bash
npm install
```

### Running Tests

Currently, no automated tests. Manual testing with curl:

```bash
# Generate a token
TOKEN=$(node generate-token | tail -1)

# Test endpoints
curl -H "Authorization: Bearer $TOKEN" http://localhost:7700/admin/db/node-status
```

### Debugging

**Enable verbose logging:**
```bash
NODE_ENV=development node app.js
```

**Check logs in real-time:**
```bash
# For Docker
docker logs -f mariadb-webhook-app

# For normal setup
tail -f logs/*.log
```

## Security Considerations

1. **JWT_SECRET**: Use a strong, random secret in production
   ```bash
   openssl rand -base64 32
   ```

2. **Database Credentials**: Never commit `.env` to git
   ```bash
   echo ".env" >> .gitignore
   ```

3. **IP Whitelisting**: Enable and restrict to known IPs
   ```bash
   IP_WHITELIST_ENABLED=true
   IP_WHITELIST_IPS=10.0.0.0/8,192.168.1.0/24
   ```

4. **Network Security**: Run behind a reverse proxy (nginx, traefik)

5. **Token Rotation**: Periodically regenerate tokens

6. **HTTPS**: Use SSL/TLS in production

## License

ISC

## Author

Mike