# ⚡ TaskFlow — Team Task Manager

A full-stack web application that helps teams manage projects, assign tasks, and track progress in real time — with role-based access control so the right people have the right permissions.

---

## What This Project Does

TaskFlow solves a simple problem: **teams need one place to organize their work.**

Instead of scattered spreadsheets or chat messages, TaskFlow gives every team:

- A shared space to create and manage projects
- A way to break projects into tasks and assign them to team members
- A visual Kanban board to see what is in progress, under review, or done
- A dashboard that shows overdue tasks, upcoming deadlines, and project progress
- Role-based permissions so admins control the project and members do the work

---

## UI Overview — What Each Screen Looks Like

### Login / Signup Page (`/`)
The entry point of the app. A centered dark card with two tabs — **Sign In** and **Create Account**. The signup form collects full name, email, password, and role (Member or Admin). After successful login the user lands on the Dashboard automatically.

### Dashboard (`/dashboard.html`)
The home screen after login. It shows:
- **6 stat cards** at the top — Total tasks, To Do, In Progress, Review, Done, and Overdue count (highlighted in red)
- **Overdue Tasks** panel — tasks past their due date with project name and due date
- **Upcoming This Week** panel — tasks due in the next 7 days
- **My Projects** list — all projects the user owns or belongs to, each with a completion progress bar, task count, and overdue count
- **Admin Global Stats** (visible to Admin role only) — total users, projects, tasks, and completed tasks across the whole system

### Projects Page (`/projects.html`)
A card grid showing all projects the user owns or is a member of. Each card displays:
- Project name and description
- Status badge (Active / Archived / Completed)
- Role indicator (Owner / Member)
- Member count
- Action buttons: **Tasks** (go to Kanban), **Manage Team** (open members modal), **Edit** (owner/admin only), **Delete** (owner only)

Clicking **Manage Team** opens a modal where you can add members by email, change their project role (Member ↔ Admin), or remove them.

### Tasks Page (`/tasks.html?project=<id>`)
A four-column Kanban board organised by status:
- 📋 **To Do**
- 🔵 **In Progress**
- 🟡 **Review**
- ✅ **Done**

Each task card shows the title, priority badge, assignee avatar, and due date (highlighted red if overdue). A quick status dropdown on each card lets you move tasks without opening the full editor. Clicking a card opens a full edit modal. Filters let you narrow tasks by status, priority, or assignee.

---

## Admin vs Member — Role-Based Access Control

There are two roles at the **project level**:

| Action | Member | Admin / Owner |
|---|:---:|:---:|
| View the project and its tasks | ✅ | ✅ |
| Create new tasks | ✅ | ✅ |
| Update status of own assigned tasks | ✅ | ✅ |
| Edit any task in the project | ❌ | ✅ |
| Delete any task | ❌ | ✅ |
| Add new members to the project | ❌ | ✅ |
| Remove members from the project | ❌ | ✅ |
| Change a member's role | ❌ | ✅ |
| Edit project name / description / status | ❌ | ✅ |
| Delete the entire project | ❌ | Owner only |

**In plain words:**
- A **Member** can see everything and work on their assigned tasks — they cannot manage the project or other people.
- A **Project Admin** can manage tasks, members, and project settings — but cannot delete the project.
- The **Owner** (whoever created the project) has full control including deletion.

There is also a **global role** set at signup (Admin / Member). Global Admins see the platform-wide stats panel on the dashboard.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend API | FastAPI (Python 3.11) |
| Database | Supabase (PostgreSQL) |
| Authentication | Supabase Auth + JWT |
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Deployment | Koyeb (Docker) |
| Security | Row Level Security (RLS) on all Supabase tables |

---

## Project Structure

```
team-task-manager/
├── Dockerfile                   ← Root-level Docker build for Koyeb
├── .dockerignore
├── .gitignore
├── README.md
├── backend/
│   ├── main.py                  ← FastAPI app, CORS, static file serving
│   ├── config.py                ← Environment variable settings
│   ├── database.py              ← Supabase client (anon + admin)
│   ├── requirements.txt
│   ├── schemas/
│   │   └── __init__.py          ← Pydantic request / response models
│   ├── routers/
│   │   ├── auth.py              ← Signup, login, logout, /me
│   │   ├── projects.py          ← Project CRUD + member management
│   │   ├── tasks.py             ← Task CRUD, filters, quick status
│   │   └── dashboard.py         ← Stats, overdue, upcoming, project stats
│   ├── middleware/
│   │   └── auth_middleware.py   ← JWT verification + role guards
│   └── utils/
│       ├── jwt_handler.py       ← Token decode and validation
│       └── validators.py        ← Email, password, field validators
└── frontend/
    ├── index.html               ← Login and Signup page
    ├── dashboard.html           ← Stats, overdue, upcoming overview
    ├── projects.html            ← Project management and team members
    ├── tasks.html               ← Kanban board and task details
    ├── css/
    │   └── style.css            ← Full design system (dark theme, components)
    └── js/
        ├── api.js               ← Central fetch client, toast notifications, auth guard
        ├── auth.js              ← Login and signup form logic
        ├── dashboard.js         ← Dashboard data rendering
        ├── projects.js          ← Project CRUD and member management
        └── tasks.js             ← Kanban board, task CRUD, filters
```

---

## API Endpoints

### Authentication
| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| POST | `/api/auth/signup` | No | Register a new user |
| POST | `/api/auth/login` | No | Login and receive JWT token |
| POST | `/api/auth/logout` | Yes | Sign out current session |
| GET | `/api/auth/me` | Yes | Get current user profile |

### Projects
| Method | Endpoint | Auth | Who Can Use |
|---|---|:---:|---|
| GET | `/api/projects/` | Yes | Logged-in user (own + member projects) |
| POST | `/api/projects/` | Yes | Any logged-in user |
| GET | `/api/projects/{id}` | Yes | Project members only |
| PATCH | `/api/projects/{id}` | Yes | Owner or Project Admin |
| DELETE | `/api/projects/{id}` | Yes | Owner only |

### Project Members
| Method | Endpoint | Auth | Who Can Use |
|---|---|:---:|---|
| GET | `/api/projects/{id}/members` | Yes | Project members |
| POST | `/api/projects/{id}/members` | Yes | Owner or Project Admin |
| PATCH | `/api/projects/{id}/members/{user_id}` | Yes | Owner or Project Admin |
| DELETE | `/api/projects/{id}/members/{user_id}` | Yes | Owner or Project Admin |

### Tasks
| Method | Endpoint | Auth | Who Can Use |
|---|---|:---:|---|
| GET | `/api/projects/{id}/tasks/` | Yes | Project members |
| POST | `/api/projects/{id}/tasks/` | Yes | Project members |
| GET | `/api/projects/{id}/tasks/{task_id}` | Yes | Project members |
| PATCH | `/api/projects/{id}/tasks/{task_id}` | Yes | Creator, Assignee, or Project Admin |
| DELETE | `/api/projects/{id}/tasks/{task_id}` | Yes | Creator or Project Admin |
| PATCH | `/api/projects/{id}/tasks/{task_id}/status` | Yes | Project members |

### Dashboard
| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| GET | `/api/dashboard/` | Yes | Full dashboard data (tasks, projects, overdue, upcoming) |
| GET | `/api/dashboard/stats/projects/{id}` | Yes | Per-project stats and member breakdown |

### Health
| Method | Endpoint | Auth | Description |
|---|---|:---:|---|
| GET | `/api/health` | No | Health check — returns `{"status":"healthy"}` |

---

## Environment Variables

Create a `backend/.env` file (never commit this):

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-anon-public-key
SUPABASE_SERVICE_KEY=your-service-role-key
JWT_SECRET=your-supabase-jwt-secret
FRONTEND_URL=https://your-app.koyeb.app
```

> Get `JWT_SECRET` from Supabase Dashboard → Project Settings → API → JWT Settings → JWT Secret.

---

## Local Development

```bash
# 1. Clone the repo
git clone https://github.com/your-username/team-task-manager.git
cd team-task-manager

# 2. Set up Python environment
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 3. Add your .env file (see above)

# 4. Run the backend (serves frontend too)
uvicorn main:app --reload --port 8000

# 5. Open in browser
# http://localhost:8000
```

The FastAPI backend serves the `frontend/` folder as static files, so you only need one server running.

---

## Deployment — Koyeb (Docker)

Koyeb gives a **free tier with no sleep / cold starts**, making it ideal for demos.

### 1. Dockerfile (root level)

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY frontend/ ./frontend/

WORKDIR /app/backend

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 2. Deploy steps

1. Push your code to GitHub (make sure `backend/.env` is in `.gitignore`)
2. Go to [koyeb.com](https://koyeb.com) → Create App → GitHub
3. Select your repo and branch (`main`)
4. Set **Builder** to `Dockerfile` and **Port** to `8000`
5. Add all five environment variables in the Koyeb dashboard
6. Click **Deploy**

### 3. Verify after deploy

```
https://your-app.koyeb.app/api/health   → {"status":"healthy"}
https://your-app.koyeb.app/api/docs     → Swagger UI
https://your-app.koyeb.app/             → Login page
```

---

## Database Setup (Supabase)

Run the SQL in `supabase/schema.sql` inside your Supabase SQL Editor. It creates:

- `profiles` — extends Supabase auth users with name and global role
- `projects` — project records with owner reference
- `project_members` — join table for project membership and role
- `tasks` — task records with status, priority, assignee, due date

Row Level Security (RLS) policies are included so the database enforces access rules even if the API is bypassed.

---

## License

MIT — free to use, modify, and deploy.