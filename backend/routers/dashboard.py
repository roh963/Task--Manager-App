from fastapi import APIRouter, Depends, HTTPException, status
from middleware.auth_middleware import get_current_user
from database import get_supabase_admin
from datetime import datetime, timezone

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _is_overdue(due_date_str: str) -> bool:
    """Return True if due_date is in the past and not None."""
    if not due_date_str:
        return False
    try:
        due = datetime.fromisoformat(due_date_str.replace("Z", "+00:00"))
        return due < datetime.now(timezone.utc)
    except Exception:
        return False


@router.get("/stats")
async def get_dashboard_stats(current_user: dict = Depends(get_current_user)):
    """
    Return aggregated stats for the current user:
    - Project counts (total, active, completed, archived)
    - Task counts (total, by status, overdue, assigned to me)
    - Recent activity (last 5 tasks updated)
    - Per-project task breakdown
    """
    try:
        admin   = get_supabase_admin()
        user_id = current_user["id"]

        # Projects
        owned_res = admin.table("projects").select("id, name, status, updated_at") \
            .eq("owner_id", user_id).execute()

        membership_res = admin.table("project_members").select("project_id") \
            .eq("user_id", user_id).execute()
        member_ids = [m["project_id"] for m in (membership_res.data or [])]

        member_projects = []
        if member_ids:
            mp = admin.table("projects").select("id, name, status, updated_at") \
                .in_("id", member_ids).neq("owner_id", user_id).execute()
            member_projects = mp.data or []

        all_projects = (owned_res.data or []) + member_projects
        project_ids  = [p["id"] for p in all_projects]

        project_stats = {
            "total":     len(all_projects),
            "active":    sum(1 for p in all_projects if p["status"] == "active"),
            "completed": sum(1 for p in all_projects if p["status"] == "completed"),
            "archived":  sum(1 for p in all_projects if p["status"] == "archived"),
        }

        # Projects
        all_tasks = []
        if project_ids:
            tasks_res = admin.table("tasks").select(
                "id, title, status, priority, due_date, assignee_id, "
                "project_id, created_by, updated_at, created_at"
            ).in_("project_id", project_ids).execute()
            all_tasks = tasks_res.data or []

        # Task aggregates
        assigned_to_me = [t for t in all_tasks if t["assignee_id"] == user_id]
        overdue_tasks  = [
            t for t in all_tasks
            if _is_overdue(t.get("due_date")) and t["status"] != "done"
        ]
        my_overdue = [
            t for t in overdue_tasks if t["assignee_id"] == user_id
        ]

        task_stats = {
            "total":          len(all_tasks),
            "todo":           sum(1 for t in all_tasks if t["status"] == "todo"),
            "in_progress":    sum(1 for t in all_tasks if t["status"] == "in_progress"),
            "review":         sum(1 for t in all_tasks if t["status"] == "review"),
            "done":           sum(1 for t in all_tasks if t["status"] == "done"),
            "overdue":        len(overdue_tasks),
            "assigned_to_me": len(assigned_to_me),
            "my_overdue":     len(my_overdue),
        }

        # Per-project breakdown
        project_breakdown = []
        for p in all_projects:
            pid   = p["id"]
            ptasks = [t for t in all_tasks if t["project_id"] == pid]
            done   = sum(1 for t in ptasks if t["status"] == "done")
            total  = len(ptasks)
            project_breakdown.append({
                "id":       pid,
                "name":     p["name"],
                "status":   p["status"],
                "total":    total,
                "done":     done,
                "overdue":  sum(
                    1 for t in ptasks
                    if _is_overdue(t.get("due_date")) and t["status"] != "done"
                ),
                "progress": round((done / total) * 100) if total else 0,
            })

        # Sort by most tasks
        project_breakdown.sort(key=lambda x: x["total"], reverse=True)

        # Overdue task detail list, limited to the top 10.
        overdue_detail = []
        for t in sorted(overdue_tasks, key=lambda x: x.get("due_date", "")):
            proj_name = next(
                (p["name"] for p in all_projects if p["id"] == t["project_id"]), "Unknown"
            )
            assignee_name = None
            if t.get("assignee_id"):
                try:
                    pr = admin.table("profiles").select("full_name") \
                        .eq("id", t["assignee_id"]).single().execute()
                    assignee_name = pr.data["full_name"] if pr.data else None
                except Exception:
                    pass

            overdue_detail.append({
                "id":           t["id"],
                "title":        t["title"],
                "status":       t["status"],
                "priority":     t["priority"],
                "due_date":     t["due_date"],
                "project_id":   t["project_id"],
                "project_name": proj_name,
                "assignee_name": assignee_name,
            })
            if len(overdue_detail) >= 10:
                break

        # Recent activity, limited to the last 8 updated tasks.
        recent_tasks = sorted(
            all_tasks,
            key=lambda x: x.get("updated_at") or x.get("created_at") or "",
            reverse=True
        )[:8]

        recent_activity = []
        for t in recent_tasks:
            proj_name = next(
                (p["name"] for p in all_projects if p["id"] == t["project_id"]), "Unknown"
            )
            recent_activity.append({
                "id":           t["id"],
                "title":        t["title"],
                "status":       t["status"],
                "priority":     t["priority"],
                "project_name": proj_name,
                "project_id":   t["project_id"],
                "updated_at":   t.get("updated_at"),
            })

        # Assigned tasks, limited to 8 with incomplete tasks first.
        my_tasks_sorted = sorted(
            assigned_to_me,
            key=lambda x: (
                x["status"] == "done",                      # done goes last
                x.get("due_date") or "9999-99-99"           # earliest due first
            )
        )[:8]

        my_tasks_detail = []
        for t in my_tasks_sorted:
            proj_name = next(
                (p["name"] for p in all_projects if p["id"] == t["project_id"]), "Unknown"
            )
            my_tasks_detail.append({
                "id":           t["id"],
                "title":        t["title"],
                "status":       t["status"],
                "priority":     t["priority"],
                "due_date":     t.get("due_date"),
                "project_name": proj_name,
                "project_id":   t["project_id"],
                "is_overdue":   _is_overdue(t.get("due_date")) and t["status"] != "done",
            })

        return {
            "user": {
                "id":        current_user["id"],
                "full_name": current_user["full_name"],
                "email":     current_user["email"],
                "role":      current_user["role"],
            },
            "project_stats":      project_stats,
            "task_stats":         task_stats,
            "project_breakdown":  project_breakdown,
            "overdue_tasks":      overdue_detail,
            "recent_activity":    recent_activity,
            "my_tasks":           my_tasks_detail,
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to load dashboard: {str(e)}"
        )


@router.get("/summary")
async def get_quick_summary(current_user: dict = Depends(get_current_user)):
    """Lightweight summary used by navbar badges."""
    try:
        admin   = get_supabase_admin()
        user_id = current_user["id"]

        assigned = admin.table("tasks").select("id, due_date, status") \
            .eq("assignee_id", user_id).neq("status", "done").execute()

        tasks    = assigned.data or []
        overdue  = sum(1 for t in tasks if _is_overdue(t.get("due_date")))

        return {
            "pending_tasks": len(tasks),
            "overdue_tasks": overdue,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Summary error: {str(e)}"
        )
