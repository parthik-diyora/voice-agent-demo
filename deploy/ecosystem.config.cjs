// PM2 process file: keeps the server running and restarts it after a crash or reboot.
//   pm2 start deploy/ecosystem.config.cjs     pm2 logs docvoice     pm2 reload docvoice
const path = require("node:path");

module.exports = {
  apps: [
    {
      name: "docvoice",
      cwd: path.join(__dirname, "..", "server"),
      script: "src/index.ts",
      interpreter: "node",
      node_args: "--import tsx",
      // One process only: documents and chats live in JSON files and in memory.
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        // Served directly (no nginx) on port 3000; open 3000 in the EC2 security group.
        // Behind nginx instead, use HOST: "127.0.0.1" and remove PORT (the .env PORT is used).
        HOST: "0.0.0.0",
        PORT: "3000",
      },
      max_memory_restart: "900M",
      kill_timeout: 5000,
      time: true,
    },
  ],
};
