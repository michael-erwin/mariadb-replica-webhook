Run with PM2
```
npm install -g pm2
pm2 start app.js --name db-admin
pm2 save
pm2 startup
```

Important caveats
1. Restarting MariaDB from Node.js
Requires proper sudo/system permissions

You may need:
```
    sudo visudo
```

Add:
```
    nodeuser ALL=(ALL) NOPASSWD: /bin/systemctl restart mariadb
```