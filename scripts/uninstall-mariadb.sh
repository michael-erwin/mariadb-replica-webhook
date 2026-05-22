#!/bin/bash

# Ensure the script runs with root/sudo privileges
if [ "$EUID" -ne 0 ]; then
  echo "Error: Please run this script as root or with sudo." >&2
  exit 1
fi

echo "=== WARNING: THIS WILL PERMANENTLY DELETE ALL MARIADB DATA ==="
read -r -p "Are you sure you want to completely remove MariaDB? (y/N): " CONFIRM
if [[ ! "$CONFIRM" =~ ^[Yy]$ ]]; then
  echo "Operation canceled."
  exit 0
fi

echo "Stopping MariaDB service..."
systemctl stop mariadb 2>/dev/null || true
systemctl disable mariadb 2>/dev/null || true

echo "Purging MariaDB packages and system files..."
apt-get purge -y mariadb-server mariadb-client mariadb-common mariadb-server-* mariadb-client-* mysql-common

echo "Removing data, log, and configuration directories..."
rm -rf /var/lib/mysql
rm -rf /etc/mysql
rm -rf /var/log/mysql
rm -rf /etc/systemd/system/mariadb.service.d

echo "Removing the mysql system user and group..."
deluser --remove-home mysql 2>/dev/null || true
delgroup mysql 2>/dev/null || true

echo "Cleaning up leftover packages and caches..."
apt-get autoremove -y
apt-get autoclean

echo "Reloading systemd daemon..."
systemctl daemon-reload

echo "=== SUCCESS: MariaDB has been completely removed from your system ==="
