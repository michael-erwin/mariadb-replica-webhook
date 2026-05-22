#!/bin/bash
set -e

# Detect Ubuntu version
. /etc/os-release
UBUNTU_CODENAME=$VERSION_CODENAME

echo "Detected Ubuntu codename: $UBUNTU_CODENAME"

# Step 1: Update system
sudo apt update
sudo apt upgrade -y

# Step 2: Install required packages
sudo apt install -y software-properties-common dirmngr apt-transport-https curl gnupg

# Step 3: Set up MariaDB key
sudo mkdir -p /etc/apt/keyrings
curl -fsSL https://mariadb.org/mariadb_release_signing_key.asc | sudo gpg --dearmor -o /etc/apt/keyrings/mariadb.gpg
sudo apt-key adv --fetch-keys 'https://mariadb.org/mariadb_release_signing_key.asc'

# Step 4: Add MariaDB 10.5 repository
sudo tee /etc/apt/sources.list.d/mariadb.list > /dev/null <<EOF
deb [trusted=yes]  http://archive.mariadb.org/mariadb-10.5.29/repo/ubuntu $UBUNTU_CODENAME main
EOF

# Step 5: Update package list
sudo apt update

# Step 6: Install MariaDB 10.5
sudo apt install -y mariadb-server mariadb-client

# Step 7: Secure MariaDB installation
echo "Securing MariaDB..."
sudo mysql_secure_installation

# Step 8: Enable MariaDB to start on boot
sudo systemctl enable mariadb
sudo systemctl start mariadb

# Step 9: Check version
echo "Installed MariaDB version:"
mariadb --version