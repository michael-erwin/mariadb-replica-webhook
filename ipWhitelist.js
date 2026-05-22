// ipWhitelist.js

/**
 * Load IP whitelist from environment variables
 * @returns {Object} Whitelist config with enabled flag and IPs array
 */
function loadWhitelist() {
  const enabled = process.env.IP_WHITELIST_ENABLED !== 'false';
  const ipsString = process.env.IP_WHITELIST_IPS || '';
  
  // Parse comma-separated IP list and trim whitespace
  const ips = ipsString
    .split(',')
    .map(ip => ip.trim())
    .filter(ip => ip.length > 0);

  return { enabled, ips };
}

/**
 * Extract client IP from request
 * Handles X-Forwarded-For header (for proxies) and direct connection
 */
function getClientIP(req) {
  // Check for X-Forwarded-For header (common in proxies)
  const forwarded = req.headers['x-forwarded-for'];

  if (forwarded) {
    // X-Forwarded-For can contain multiple IPs, take the first one
    let fIp = forwarded.split(',')[0].trim();

    // Normalize IPv4-mapped IPv6
    if (fIp.startsWith('::ffff:')) {
      return fIp.replace('::ffff:', '');
    }

    return fIp;
  }
  
  // Fall back to direct connection IP
  let ip = req.ip || req.socket.remoteAddress;

  // Normalize IPv4-mapped IPv6
  if (ip.startsWith('::ffff:')) {
    ip = ip.replace('::ffff:', '');
  }

  return ip;
}

/**
 * Middleware to check if requesting IP is whitelisted
 */
function ipWhitelistMiddleware() {
  return (req, res, next) => {
    const whitelist = loadWhitelist();

    // If whitelist is disabled, allow all traffic
    if (!whitelist.enabled) {
      return next();
    }

    const clientIP = getClientIP(req);

    // Check if client IP is in whitelist
    if (!whitelist.ips.includes(clientIP)) {
      return res.status(403).json({
        error: 'Access forbidden',
        message: `IP address ${clientIP} is not whitelisted`
      });
    }

    next();
  };
}

module.exports = ipWhitelistMiddleware;
