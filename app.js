require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const fs = require('fs-extra');
const { exec } = require('child_process');

const logger = require('./logger');
const authMiddleware = require('./auth');
const ipWhitelistMiddleware = require('./ipWhitelist');

const app = express();
app.use(express.json());

// ===== MIDDLEWARE =====
// IP whitelist check (runs first, before auth)
app.use(ipWhitelistMiddleware());

// Sanitize sensitive data from request body
function sanitizeBody(body) {
  if (!body || typeof body !== 'object') return body;
  
  const sensitiveKeys = ['password', 'new_master_password', 'token', 'secret', 'api_key', 'apiKey'];
  const sanitized = JSON.parse(JSON.stringify(body));
  
  for (const key in sanitized) {
    if (sensitiveKeys.some(sensitive => key.toLowerCase().includes(sensitive.toLowerCase()))) {
      sanitized[key] = '***REDACTED***';
    }
  }
  
  return sanitized;
}

// Request logging middleware
app.use((req, res, next) => {
  const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.socket.remoteAddress || req.ip;
  const sanitizedBody = sanitizeBody(req.body);
  logger.info({ ip, method: req.method, endpoint: req.path, body: sanitizedBody }, "Request received");
  next();
});

// ===== CONFIG =====
const DB_CONFIG = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  port: process.env.DB_PORT || 3306
};

const MY_CNF_PATH = process.env.MY_CNF_PATH;
const SERVICE_NAME = process.env.DB_SERVICE;

let inProgress = false;

// ===== UTIL =====
function execCmd(cmd) {
  return new Promise((resolve, reject) => {
    exec(cmd, (err, stdout, stderr) => {
      if (err) return reject(stderr || err.message);
      resolve(stdout);
    });
  });
}

async function updateConfigWritable(enableWritable) {
  let content = await fs.readFile(MY_CNF_PATH, 'utf8');

  if (enableWritable) {
    content = content
      .replace(/^\s*read_only\s*=.*$/gm, '# read_only disabled');
  } else {
    // enforce read_only
    content = content.replace(/^\s*#?\s*read_only\s*=.*$/gm, 'read_only = 1');
  }

  await fs.writeFile(MY_CNF_PATH, content);
}

async function restartDB() {
  await execCmd(`systemctl restart ${SERVICE_NAME}`);
}

// ===== PROMOTE =====
async function promoteDB() {
  const conn = await mysql.createConnection(DB_CONFIG);

  try {
    // sanity check: must be replica
    const [slaveStatus] = await conn.query("SHOW SLAVE STATUS");
    if (!slaveStatus.length) {
      throw new Error("Node is not a replica (no SLAVE STATUS)");
    }

    await conn.query("STOP SLAVE");
    await conn.query("RESET SLAVE ALL");

    await conn.query("SET GLOBAL read_only = 0");

    const [rows] = await conn.query("SHOW MASTER STATUS");
    return rows;

  } finally {
    await conn.end();
  }
}

// ===== DEMOTE =====
async function demoteDB(newMaster) {
  const port = newMaster.new_master_port || '3306';
  const gtidPosition = newMaster.master_gtid_position || 'slave_pos';
  const conn = await mysql.createConnection(DB_CONFIG);

  try {
    // sanity check: must be master
    const [slaveStatus] = await conn.query("SHOW SLAVE STATUS");
    if (slaveStatus.length) {
      throw new Error("Node is already a replica (has SLAVE STATUS)");
    }

    await conn.query("SET GLOBAL read_only = 1");

    await conn.query("STOP SLAVE");
    await conn.query("RESET MASTER");
    await conn.query("RESET SLAVE ALL");

    await conn.query(`
      CHANGE MASTER TO
        MASTER_HOST='${newMaster.new_master_host}',
        MASTER_PORT=${port},
        MASTER_USER='${newMaster.new_master_user}',
        MASTER_PASSWORD='${newMaster.new_master_password}',
        MASTER_USE_GTID=${gtidPosition}
    `);

    await conn.query("START SLAVE");

    const [status] = await conn.query("SHOW SLAVE STATUS");
    return status;

  } finally {
    await conn.end();
  }
}

// ===== GET NODE STATUS =====
async function getNodeStatus() {
  const conn = await mysql.createConnection(DB_CONFIG);

  try {
    const [slaveStatus] = await conn.query("SHOW SLAVE STATUS");
    
    if (slaveStatus.length) {
      return { role: "slave", slaveStatus: slaveStatus[0] };
    } else {
      const [masterStatus] = await conn.query("SHOW MASTER STATUS");
      return { role: "master", masterStatus: masterStatus[0] };
    }

  } finally {
    await conn.end();
  }
}

// ===== ROUTES =====

// 🔼 PROMOTE (replica → master)
app.post('/admin/db/promote', authMiddleware, async (req, res) => {
  if (inProgress) {
    return res.status(409).json({ error: 'Operation in progress' });
  }

  inProgress = true;
  const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.socket.remoteAddress || req.ip;
  logger.info({ ip, endpoint: req.path }, "Promote requested");

  try {
    // await updateConfigWritable(true);
    // logger.info("DB config set to writable");

    // await restartDB();
    // logger.info("DB restarted");

    const status = await promoteDB();
    logger.info({ status }, "Promote success");

    res.json({ success: true, status });

  } catch (err) {
    if (err.message && err.message.includes("Node is not a replica")) {
      logger.info("Node is already a master");
      res.json({ success: true, message: "Already primary" });
    } else {
      logger.error({ err }, "Promote failed");
      res.status(500).json({ error: err.toString() });
    }

  } finally {
    inProgress = false;
  }
});

// 🔽 DEMOTE (master → replica)
app.post('/admin/db/demote', authMiddleware, async (req, res) => {
  if (inProgress) {
    return res.status(409).json({ error: 'Operation in progress' });
  }

  const {
    new_master_host,
    new_master_port,
    new_master_user,
    new_master_password,
    master_gtid_position
  } = req.body;

  if (!new_master_host || !new_master_user || !new_master_password) {
    return res.status(400).json({
      error: "Missing new master connection info"
    });
  }

  inProgress = true;
  const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.socket.remoteAddress || req.ip;
  logger.info({ ip, endpoint: req.path }, "Demote requested");

  try {
    // await updateConfigWritable(false);
    // logger.info("DB config set to read_only");

    // await restartDB();
    // logger.info("DB restarted");

    const status = await demoteDB(req.body);
    logger.info({ status }, "Demote success");

    res.json({ success: true, status });

  } catch (err) {
    if (err.message && err.message.includes("Node is already a replica")) {
      logger.info("Node is already a replica");
      res.json({ success: true, message: "Already replica" });
    } else {
      logger.error({ err }, "Demote failed");
      res.status(500).json({ error: err.toString() });
    }

  } finally {
    inProgress = false;
  }
});

// 📍 GET NODE STATUS
app.get('/admin/db/node-status', authMiddleware, async (req, res) => {
  const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.socket.remoteAddress || req.ip;
  logger.info({ ip, endpoint: req.path }, "Get node status requested");

  try {
    const nodeStatus = await getNodeStatus();
    logger.info({ nodeStatus }, "Node status retrieved");

    res.json({ success: true, ...nodeStatus });

  } catch (err) {
    logger.error({ err }, "Failed to retrieve node status");
    res.status(500).json({ error: err.toString() });
  }
});

// ===== START =====
const PORT = parseInt(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  logger.info(`Server running on port ${PORT}`);
});