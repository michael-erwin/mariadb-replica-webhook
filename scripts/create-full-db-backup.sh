#!/bin/bash

# Base backup directory
BACKUP_DIR="/backups"

# Create a timestamp for folder naming: YYYYMMDD_HHMMSS
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

# Full backup path
FULL_BACKUP_PATH="$BACKUP_DIR/full_backup_$TIMESTAMP"

# Create the backup folder
mkdir -p "$FULL_BACKUP_PATH"

# Run mariadb-backup to create a full backup
mariadb-backup --backup \
               --target-dir="$FULL_BACKUP_PATH" \
               --user=root

# Prepare the backup (apply logs)
mariadb-backup --prepare \
               --target-dir="$FULL_BACKUP_PATH"

echo "Backup and preparation completed: $FULL_BACKUP_PATH"