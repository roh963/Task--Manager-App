# TaskFlow — Team Task Manager

A full-stack web application that helps teams manage projects, assign tasks, and track progress in real time — with role-based access control so the right people have the right permissions.

---

## What This Project Does

TaskFlow solves a simple problem: **teams need one place to organize their work.**

Instead of scattered spreadsheets or chat messages, TaskFlow gives every team:
- A shared space to create and manage projects
- A way to break projects into tasks and assign them to team members
- A visual Kanban board to see what is in progress, under review, or done
- A dashboard that shows overdue tasks, progress charts, and recent activity
- Role-based permissions so admins control the project and members do the work

---

## UI Overview — What Each Screen Looks Like

### Login / Signup Page (`/`)
The entry point of the app. A centered card on a purple gradient background with two tabs — Login and Sign Up. The signup form collects name, email, and password, and shows a live password strength meter as you type. After successful login, the user lands on the Dashboard automatically.

### Dashboard (`/dashboard.html`)
The home screen after login. It shows:
- **6 stat cards** at the top — Total Projects, Total Tasks, In Progress, Completed, Assigned to Me, and Overdue count
- **A red warning banner** that appears when any tasks are past their due date
- **A donut chart** showing task status breakdown (To Do / In Progress / Review / Done)
- **Project progress bars** showing completion percentage for each project
- **My Assigned Tasks** list — tasks assigned to the logged-in user, sorted by due date
- **Recent Activity** feed — the 8 most recently updated tasks
- **Overdue Tasks table** — full list of overdue tasks with assignee, priority, due date, and a direct link

### Projects Page (`/projects.html`)
A card grid showing all projects the user owns or is a member of. Each card displays:
- Project name and description
- Status badge (Active / Completed / Archived)
- Role badge (Owner / Member)
- Task progress bar (e.g. 3/10 tasks done — 30%)
- Member count and task count
- Action buttons: Tasks, Members, Edit (owner only), Delete (owner only)

Clicking **Members** opens a modal where you can add team members by email, change their role, or remove them.

### Tasks Page (`/tasks.html?project_id=...`)
A four-column Kanban board organized by status:
- 📋 To Do
- 🔵 In Progress
- 🟡 Review
- ✅ Done

Each task card shows title, priority badge, assignee name, and due date (red if overdue). Clicking a card opens a detail modal with a quick status update bar. You can also edit the full task from the detail view. Filters let you narrow tasks by status or priority.

### My Tasks Page (`/tasks.html`)
Same Kanban board but filtered to only tasks assigned to the logged-in user, across all projects. Useful for seeing your personal workload in one place.

---

## Admin vs Member — What Is the Difference?

This is the core of role-based access control (RBAC). There are two roles at the project level:

| Action | Member | Admin / Owner |
|---|:---:|:---:|
| View the project and its tasks | ✅ | ✅ |
| Create new tasks | ✅ | ✅ |
| Update status of tasks assigned to them | ✅ | ✅ |
| Edit any task in the project | ❌ | ✅ |
| Delete any task | ❌ | ✅ |
| Add new members to the project | ❌ | ✅ |
| Remove members from the project | ❌ | ✅ |
| Change a member's role | ❌ | ✅ |
| Edit the project name, description, or status | ❌ | ✅ |
| Delete the entire project | ❌ | Owner only |

**In plain words:**
- A **Member** can see everything and work on their own tasks — they cannot manage the project or other people.
- A **Project Admin** can manage tasks, people, and project settings — but cannot delete the project.
- The **Owner** (whoever created the project) has full control including deleting the project.

When you add someone to a project, you choose whether they join as Member or Admin. You can also promote or demote them later from the Members modal.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend API | FastAPI (Python) |
| Database | Supabase (PostgreSQL) |
| Authentication | Supabase Auth with JWT |
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| Deployment | Railway |
| Security | Row Level Security (RLS) on all tables |

---

## Project Structure

```
team-task-manager/
├── backend/
│   ├── main.py                  ← FastAPI app, CORS, static file serving
│   ├── config.py                ← Environment variable settings
│   ├── database.py              ← Supabase client (anon + admin)
│   ├── schemas/__init__.py      ← Pydantic request/response models
│   ├── routers/
│   │   ├── auth.py              ← Signup, login, logout endpoints
│   │   ├── projects.py          ← Project CRUD + member management
│   │   ├── tasks.py             ← Task CRUD + filters + assignment
│   │   └── dashboard.py         ← Stats, overdue, activity feed
│   ├── middleware/
│   │   └── auth_middleware.py   ← JWT verification, role guards
│   ├── utils/
│   │   ├── jwt_handler.py       ← Token utilities
│   │   └── validators.py        ← Email, password, field validators
│   └── requirements.txt
├── frontend/
│   ├── index.html               ← Login and Signup page
│   ├── dashboard.html           ← Stats and overdue overview
│   ├── projects.html            ← Project management and team members
│   ├── tasks.html               ← Kanban board and task details
│   ├── css/style.css            ← Full design system (variables, components)
│   └── js/
│       ├── api.js               ← Central fetch client, toast notifications
│       ├── auth.js              ← Login and signup logic
│       ├── dashboard.js         ← Dashboard rendering and charts
│       ├── projects.js          ← Project and member management
│       └── tasks.js             ← Kanban board, task CRUD
├── Procfile                     ← Railway start command
├── railway.toml                 ← Railway deployment config
└── README.md
```

---

## API Endpoints

| Method | Endpoint | Auth Required | Who Can Use |
|---|---|:---:|---|
| POST | `/api/auth/signup` | No | Anyone |
| POST | `/api/auth/login` | No | Anyone |
| POST | `/api/auth/logout` | Yes | Logged-in user |
| GET | `/api/projects` | Yes | Logged-in user |
| POST | `/api/projects` | Yes | Logged-in user |
| PATCH | `/api/projects/{id}` | Yes | Owner or Project Admin |
| DELETE | `/api/projects/{id}` | Yes | Owner only |
| GET | `/api/projects/{id}/members` | Yes | Project members |
| POST | `/api/projects/{id}/members` | Yes | Owner or Project Admin |
| PATCH | `/api/projects/{id}/members/{mid}` | Yes | Owner or Project Admin |
| DELETE | `/api/projects/{id}/members/{mid}` | Yes | Admin, or self-removal |
| GET | `/api/tasks/project/{pid}` | Yes | Project members |
| POST | `/api/tasks/project/{pid}` | Yes | Project members |
| GET | `/api/tasks/{id}` | Yes | Project members |
| PATCH | `/api/tasks/{id}` | Yes | Creator, Assignee, or Admin |
| DELETE | `/api/tasks/{id}` | Yes | Owner or Project Admin |
| GET | `/api/tasks/my/assigned` | Yes | Logged-in user |
| GET | `/api/dashboard/stats` | Yes | Logged-in user |
| GET | `/api/dashboard/summary` | Yes | Logged-in user |
| GET | `/api/health` | No | Anyone |

---

