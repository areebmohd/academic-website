# Deployment & Update Guide (Single-Client Deployment)

Each client gets an isolated deployment (own server/container and own database). Never share one database across different clients.

---

## Option 1: Docker Compose (App + PostgreSQL)

1. Copy `.env.example` to `.env` (or edit `docker-compose.yml` environment variables with strong secrets).
2. Create an empty config file so Docker mounts it cleanly:
   ```bash
   touch institute.config.json
   ```
3. Start App + PostgreSQL:
   ```bash
   docker compose up -d --build
   ```
4. The container automatically runs `npm run migrate` and starts on port `3000`.
5. Open `https://your-domain.com` (or `http://server-ip:3000`) to complete the **First-Run Setup Wizard**.

---

## Option 2: Linux VPS (Ubuntu + Node.js 22+ + PostgreSQL + PM2 + Nginx + SSL)

### 1. Install Prerequisites
```bash
sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx postgresql
# Install Node.js 22+ (via NodeSource or nvm)
npm install -g pm2
```

### 2. Create PostgreSQL Database
```bash
sudo -u postgres psql -c "CREATE USER academic WITH PASSWORD 'strong_password';"
sudo -u postgres psql -c "CREATE DATABASE academic_platform OWNER academic;"
```

### 3. Configure `.env` & Run Migrations
```bash
cp .env.example .env
# Edit .env:
#   NODE_ENV=production
#   TRUST_PROXY=true
#   COOKIE_SECURE=true
#   DB_DIALECT=postgres
#   DATABASE_URL=postgres://academic:strong_password@localhost:5432/academic_platform
#   SESSION_SECRET=<64-char-random-string>
#   BASE_URL=https://portal.clientschool.com

npm ci --omit=dev
npm run migrate
pm2 start src/server.js --name academic-portal
pm2 save
pm2 startup
```

### 4. Configure Nginx Reverse Proxy & SSL
Create `/etc/nginx/sites-available/academic-portal`:
```nginx
server {
    listen 80;
    server_name portal.clientschool.com;

    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Enable and add free HTTPS SSL:
```bash
sudo ln -s /etc/nginx/sites-available/academic-portal /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d portal.clientschool.com
```

---

## Safe Update Procedure (Zero Data Loss)

Client-specific files (`.env`, `institute.config.json`, `uploads/`, `backups/`, and the database) are ignored by Git (`.gitignore`).

1. **Take a backup first:**
   ```bash
   npm run backup
   ```
2. **Pull the new version:**
   ```bash
   git pull origin main
   npm ci --omit=dev
   ```
3. **Run new migrations safely:**
   ```bash
   npm run migrate
   ```
4. **Restart the server:**
   - PM2: `pm2 restart academic-portal`
   - Docker: `docker compose up -d --build`
