# AI Recruitment Platform

Full-stack recruitment dashboard with Laravel API backend + React/Tailwind frontend.

## Stack
- **Frontend**: React 19 + Vite + Tailwind CSS v4 + Recharts
- **Backend**: Laravel 11 + Sanctum Auth + MySQL
- **Cache/Queue**: Redis (or file/sync for local dev)

---

## Quick Start (Local — No Docker)

### Prerequisites
- PHP 8.2+ with extensions: `pdo_mysql`, `mbstring`, `zip`, `bcmath`
- Composer
- MySQL 8.0 or MariaDB 10.6+
- Node.js 18+

---

### 1. Database Setup

Create the MySQL database:
```sql
CREATE DATABASE recruitment_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'recruitai'@'localhost' IDENTIFIED BY 'secret';
GRANT ALL PRIVILEGES ON recruitment_platform.* TO 'recruitai'@'localhost';
FLUSH PRIVILEGES;
```

---

### 2. Backend Setup

```bash
cd recruitment-platform/backend

# Install PHP dependencies
composer install

# Update .env with your DB credentials
# Edit DB_USERNAME and DB_PASSWORD in .env

# Run migrations
php artisan migrate

# Seed with demo data (creates admin + 12 candidates + 8 jobs + applications)
php artisan db:seed

# Start Laravel API server on port 8000
php artisan serve --port=8000
```

**Demo login credentials (created by seeder):**
- Email: `admin@recruitai.com`
- Password: `password`

---

### 3. Frontend Setup

```bash
cd recruitment-platform/frontend

# Dependencies already installed (npm install was run)
# Start Vite dev server on port 5173
npm run dev
```

Open: **http://localhost:5173**

The Vite proxy forwards `/api/*` → `http://localhost:8000/api/*`

---

## Docker Setup (Recommended)

```bash
# From project root
docker-compose up -d

# Run migrations + seed inside container
docker exec recruitai_laravel php artisan migrate --seed
```

Open: **http://localhost:5173**

---

## All Dashboard Pages

| Page | URL | Features |
|------|-----|---------|
| Login | `/login` | JWT auth, demo credentials |
| Dashboard | `/` | Stats, charts, recent activity |
| Candidates | `/candidates` | List, create, edit, delete, search, filter |
| Candidate Detail | `/candidates/:id` | Profile, skills, experience, applications, AI score |
| Jobs | `/jobs` | List, create, edit, publish, delete |
| Job Detail | `/jobs/:id` | Full job view, applications list |
| Applications | `/applications` | List, create, stage pipeline, filter |
| Application Detail | `/applications/:id` | Stage progression, AI assessment, notes |
| Interviews | `/interviews` | Schedule AI/human interviews |
| AI Tasks | `/ai-tasks` | Monitor tasks, human review approval |
| Organizations | `/organizations` | Multi-tenant org management |
| Users | `/users` | User CRUD with role assignment |
| Audit Logs | `/audit-logs` | Immutable activity log |

---

## API Endpoints

All endpoints: `http://localhost:8000/api/v1/`

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/login` | Login → returns Bearer token |
| POST | `/auth/logout` | Logout |
| GET | `/dashboard/stats` | Dashboard statistics |
| GET/POST | `/candidates` | List / Create candidates |
| GET/PUT/DELETE | `/candidates/{id}` | Show / Update / Delete |
| GET | `/candidates/{id}/applications` | Candidate's applications |
| POST | `/candidates/{id}/ai-tasks` | Trigger AI task |
| GET/POST | `/jobs` | List / Create jobs |
| GET/PUT/DELETE | `/jobs/{id}` | Show / Update / Delete |
| POST | `/jobs/{id}/publish` | Publish job |
| GET/POST | `/applications` | List / Create applications |
| PATCH | `/applications/{id}/stage` | Update pipeline stage |
| PATCH | `/applications/{id}/notes` | Save recruiter notes |
| POST | `/applications/{id}/rank` | Trigger AI ranking |
| GET/POST | `/interviews` | List / Schedule interviews |
| GET | `/ai-tasks` | List AI tasks |
| POST | `/ai-tasks/{id}/review` | Approve / Reject AI task |
| POST | `/ai-tasks/{id}/retry` | Retry failed task |
| GET/POST/PUT/DELETE | `/organizations` | Organization CRUD |
| GET/POST/PUT/DELETE | `/users` | User CRUD |
| GET | `/audit-logs` | Audit log (read-only) |
