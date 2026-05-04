require('dotenv').config();

const express = require('express');
const mysql = require('mysql2/promise');
const fs = require('fs-extra');
const { exec } = require('child_process');

const logger = require('./logger');
const authMiddleware = require('./auth');

const app = express();
app.use(express.json());

// ===== CONFIG =====
const DB_CONFIG = {
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS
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
      //.replace(/^\s*super_read_only\s*=.*$/gm, '# super_read_only disabled');
  } else {
    // enforce read_only
    content = content.replace(/^\s*#?\s*read_only\s*=.*$/gm, 'read_only = 1');
    //content = content.replace(/^\s*#?\s*super_read_only\s*=.*$/gm, 'super_read_only = 1');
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
  const conn = await mysql.createConnection(DB_CONFIG);

  try {
    await conn.query("SET GLOBAL read_only = 1");

    await conn.query("STOP SLAVE");
    await conn.query("RESET SLAVE ALL");

    await conn.query(`
      CHANGE MASTER TO
        MASTER_HOST='${newMaster.host}',
        MASTER_USER='${newMaster.user}',
        MASTER_PASSWORD='${newMaster.password}',
        MASTER_USE_GTID=slave_pos
    `);

    await conn.query("START SLAVE");

    const [status] = await conn.query("SHOW SLAVE STATUS");
    return status;

  } finally {
    await conn.end();
  }
}

// ===== GET LATEST GTID =====
async function getLatestGTID() {
  const conn = await mysql.createConnection(DB_CONFIG);

  try {
    const [rows] = await conn.query("SHOW MASTER STATUS");
    if (!rows.length) {
      throw new Error("Unable to retrieve master status");
    }
    return rows[0].Executed_Gtid_Set;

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
  logger.info("Promote requested");

  try {
    await updateConfigWritable(true);
    logger.info("Config set to writable");

    await restartDB();
    logger.info("DB restarted");

    const status = await promoteDB();
    logger.info({ status }, "Promote success");

    res.json({ success: true, status });

  } catch (err) {
    logger.error({ err }, "Promote failed");
    res.status(500).json({ error: err.toString() });

  } finally {
    inProgress = false;
  }
});

// 🔽 DEMOTE (master → replica)
app.post('/admin/db/demote', authMiddleware, async (req, res) => {
  if (inProgress) {
    return res.status(409).json({ error: 'Operation in progress' });
  }

  const { host, user, password } = req.body;

  if (!host || !user || !password) {
    return res.status(400).json({
      error: "Missing new master connection info"
    });
  }

  inProgress = true;
  logger.info("Demote requested");

  try {
    await updateConfigWritable(false);
    logger.info("Config set to read_only");

    await restartDB();
    logger.info("DB restarted");

    const status = await demoteDB({ host, user, password });
    logger.info({ status }, "Demote success");

    res.json({ success: true, status });

  } catch (err) {
    logger.error({ err }, "Demote failed");
    res.status(500).json({ error: err.toString() });

  } finally {
    inProgress = false;
  }
});

// 📊 GET LATEST GTID
app.get('/admin/db/latest-gtid', authMiddleware, async (req, res) => {
  logger.info("Get latest GTID requested");

  try {
    const gtid = await getLatestGTID();
    logger.info({ gtid }, "Latest GTID retrieved");

    res.json({ success: true, gtid });

  } catch (err) {
    logger.error({ err }, "Failed to retrieve latest GTID");
    res.status(500).json({ error: err.toString() });
  }
});

// ===== START =====
app.listen(process.env.PORT, () => {
  logger.info(`Server running on port ${process.env.PORT}`);
});