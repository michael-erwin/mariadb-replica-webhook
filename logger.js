// logger.js
const pino = require('pino');
const fs = require('fs-extra');
const path = require('path');
const dayjs = require('dayjs');

const logDir = process.env.LOG_DIR || './logs';
fs.ensureDirSync(logDir);

function getLogStream() {
  const date = dayjs().format('YYYY-MM-DD');
  const filePath = path.join(logDir, `${date}.log`);

  return pino.destination({
    dest: filePath,
    sync: false
  });
}

const logger = pino({
  timestamp: () => `,"time":"${dayjs().format('YYYY-MM-DD HH:mm:ss')}"`
}, getLogStream());

module.exports = logger;