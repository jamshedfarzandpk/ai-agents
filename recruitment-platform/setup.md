# Setup Instructions

## Quick Local Setup (Without Docker)

### 1. Create MySQL Database

Run this SQL (via MySQL CLI, phpMyAdmin, or any SQL client):

```sql
CREATE DATABASE recruitment_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Or via command line:
```bash
mysql -u root -p -e "CREATE DATABASE recruitment_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

### 2. Configure Backend

```bash
cd backend

# Copy .env (already exists with defaults)
# Update DB_PASSWORD if needed

# Install dependencies (requires PHP 8.2+ & Composer)
composer install

# Run migrations
php artisan migrate

# Seed demo data
php artisan db:seed

# Start Laravel API
php artisan serve --port=8000
```

### 3. Start Frontend

```bash
cd frontend

# Already installed: npm install
# Start dev server
npm run dev
```

Navigate to: **http://localhost:5174** (or 5173 if available)

---

## Demo Login

- **Email**: `admin@recruitai.com`
- **Password**: `password`

---

## Database Seeder Creates:

- **1 Organization**: TechVision GmbH
- **3 Users**: Admin, Recruiter, Hiring Manager
- **12 Candidates**: With profiles, skills, work experience
- **8 Jobs**: Various roles across departments
- **~30 Applications**: Linked candidates to jobs with stages
- **~15 AI Tasks**: Various statuses including awaiting review
- **8 Interview Sessions**: Completed and scheduled
- **30 Audit Logs**: Sample activity records

---

## API Test

```bash
# Login
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@recruitai.com","password":"password"}'

# Get candidates (use token from login)
curl http://localhost:8000/api/v1/candidates \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## Full Feature List

✅ Complete CRUD for: Candidates, Jobs, Applications, Interviews, AI Tasks, Organizations, Users  
✅ Authentication with Laravel Sanctum (Bearer tokens)  
✅ Dashboard with charts (Recharts)  
✅ Application pipeline with drag-drop stage changes  
✅ AI Task review workflow with human approval  
✅ Immutable audit logs for compliance  
✅ Multi-tenant organization support  
✅ Role-based permissions (5 roles)  
✅ Search and pagination on all tables  
✅ Responsive Tailwind UI  
✅ Real-time validation with toast notifications  
✅ Modal forms for create/edit  
✅ Detail pages with nested relationships  
✅ Stats cards and data visualizations  

---

## Tech Stack

**Frontend:**
- React 19 + Vite 8
- Tailwind CSS v4 (with @tailwindcss/vite)
- React Router v7
- Axios for API
- Recharts for charts
- Lucide React for icons
- React Hot Toast for notifications

**Backend:**
- Laravel 11
- Laravel Sanctum (API auth)
- MySQL 8.0
- Eloquent ORM with UUIDs
- API Resources for JSON responses
- Service layer + Repository pattern
- Domain-driven folder structure
- Audit logging service
- CORS configured

---

## Folder Structure

```
backend/
├── app/
│   ├── Http/Controllers/Api/    # All API controllers
│   ├── Models/                   # Eloquent models (9 models)
│   └── Services/                 # Business logic services
├── database/
│   ├── migrations/               # 9 migration files
│   └── seeders/                  # Demo data seeder
├── routes/api.php                # All API routes
└── .env                          # Config (DB credentials)

frontend/
├── src/
│   ├── components/               # Reusable UI (Table, Modal, Badge, etc.)
│   ├── pages/                    # 13 pages (Dashboard, Candidates, Jobs, etc.)
│   ├── context/AuthContext.jsx  # Auth state management
│   ├── lib/api.js                # Axios instance with interceptors
│   └── App.jsx                   # Router setup
└── vite.config.js                # Vite + Tailwind + proxy
```

---

## Production Deployment Notes

- Set `APP_DEBUG=false` in backend/.env
- Generate new `APP_KEY`: `php artisan key:generate`
- Use Redis for cache/sessions/queues
- Set up queue worker: `php artisan queue:work`
- Build frontend: `npm run build` → serve `dist/` via nginx
- Configure CORS for production frontend URL
- Enable rate limiting
- Set up SSL/TLS certificates
- Configure MySQL replication for high availability
- Consider AWS RDS, ElastiCache for production

---

## Troubleshooting

**"Access denied for user" error:**
- Update `DB_USERNAME` and `DB_PASSWORD` in `backend/.env`

**"SQLSTATE[HY000] [2002] Connection refused":**
- Ensure MySQL is running
- Check `DB_HOST` in `.env` (use `127.0.0.1` not `localhost` on Windows)

**CORS errors:**
- Verify `FRONTEND_URL` in `backend/.env` matches your frontend URL
- Check `config/cors.php` includes correct origin

**Port 5173 already in use:**
- Vite will auto-increment to 5174, 5175, etc.
- Update proxy in `vite.config.js` if needed

**"composer: command not found":**
- Install Composer: https://getcomposer.org/download/

**"php artisan: command not found":**
- Ensure PHP 8.2+ is installed and in PATH
- Check: `php -v`
