#!/bin/bash

# Ensure the script runs with root/sudo privileges
if [ "$EUID" -ne 0 ]; then
  echo "Error: Please run this script as root or with sudo." >&2
  exit 1
fi

# Prompt user for a numeric Server ID
while true; do
  read -r -p "Enter MySQL Server ID (integer): " SERVER_ID
  if [[ "$SERVER_ID" =~ ^[0-9]+$ ]]; then
    break
  else
    echo "Invalid input. Please enter a valid number."
  fi
done

# Define the target path
CONF_DIR="/etc/mysql/conf.d"
CONF_FILE="$CONF_DIR/99-replication.cnf"

# Create the directory if it does not exist
mkdir -p "$CONF_DIR"

# Write configuration block to file
cat << EOF > "$CONF_FILE"
[mysqld]
server_id     = $SERVER_ID
log_bin       = /var/log/mysql/mysql-bin.log
relay_log     = /var/log/mysql/mysql-relay-bin.log
binlog_format = ROW
gtid_strict_mode = ON
log_slave_updates = ON
expire_logs_days = 7
binlog_annotate_row_events = ON
EOF

# Set secure permissions
chmod 644 "$CONF_FILE"

echo "Success: Configuration written to $CONF_FILE"
