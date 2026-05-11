from fastapi import APIRouter, Depends, HTTPException, status, Query
from middleware.auth_middleware import get_current_user, require_project_admin
from database import get_supabase_admin
from schemas import TaskCreate, TaskUpdate
from utils.validators import validate_non_empty
from typing import Optional

router = APIRouter(prefix="/tasks", tags=["Tasks"])


# Helpers

def _assert_project_member(project_id: str, user_id: str, admin=None):
    """Raise 403 if user has no access to the project."""
    if admin is None:
        admin = get_supabase_admin()
    try:
        owner = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if owner.data and owner.data["owner_id"] == user_id:
            return

        member = admin.table("project_members").select("id") \
            .eq("project_id", project_id).eq("user_id", user_id).execute()
        if not member.data:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not a member of this project"
            )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Membership check failed: {str(e)}"
        )


def _enrich_task(task: dict, admin) -> dict:
    """Attach assignee and creator profile info to a task dict."""
    try:
        if task.get("assignee_id"):
            p = admin.table("profiles").select("id, full_name, email") \
                .eq("id", task["assignee_id"]).single().execute()
            task["assignee"] = p.data if p.data else None
        else:
            task["assignee"] = None

        if task.get("created_by"):
            p = admin.table("profiles").select("id, full_name, email") \
                .eq("id", task["created_by"]).single().execute()
            task["creator"] = p.data if p.data else None
        else:
            task["creator"] = None
    except Exception:
        task["assignee"] = None
        task["creator"]  = None

    return task


# Project task routes

@router.get("/project/{project_id}")
async def list_project_tasks(
    project_id: str,
    status_filter: Optional[str]   = Query(None, alias="status"),
    priority_filter: Optional[str] = Query(None, alias="priority"),
    assignee_filter: Optional[str] = Query(None, alias="assignee_id"),
    current_user: dict = Depends(get_current_user)
):
    """List tasks for a project with optional filters."""
    try:
        admin = get_supabase_admin()
        _assert_project_member(project_id, current_user["id"], admin)

        query = admin.table("tasks").select("*").eq("project_id", project_id)

        if status_filter:
            query = query.eq("status", status_filter)
        if priority_filter:
            query = query.eq("priority", priority_filter)
        if assignee_filter:
            query = query.eq("assignee_id", assignee_filter)

        result = query.order("created_at", desc=True).execute()
        tasks  = result.data or []

        enriched = [_enrich_task(t, admin) for t in tasks]
        return {"tasks": enriched, "total": len(enriched)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch tasks: {str(e)}"
        )


@router.post("/project/{project_id}", status_code=status.HTTP_201_CREATED)
async def create_task(
    project_id: str,
    payload: TaskCreate,
    current_user: dict = Depends(get_current_user)
):
    """Create a task inside a project."""
    try:
        admin = get_supabase_admin()
        _assert_project_member(project_id, current_user["id"], admin)
        validate_non_empty(payload.title, "Task title")

        # Validate assignee is actually in the project
        if payload.assignee_id:
            member_check = admin.table("project_members").select("id") \
                .eq("project_id", project_id) \
                .eq("user_id", payload.assignee_id).execute()
            owner_check = admin.table("projects").select("owner_id") \
                .eq("id", project_id).single().execute()
            is_owner = (owner_check.data or {}).get("owner_id") == payload.assignee_id

            if not member_check.data and not is_owner:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Assignee must be a member of this project"
                )

        task_data = {
            "title":       payload.title.strip(),
            "description": payload.description.strip() if payload.description else None,
            "project_id":  project_id,
            "assignee_id": payload.assignee_id or None,
            "created_by":  current_user["id"],
            "status":      payload.status,
            "priority":    payload.priority,
            "due_date":    payload.due_date.isoformat() if payload.due_date else None,
        }

        result = admin.table("tasks").insert(task_data).execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to create task"
            )

        task = _enrich_task(result.data[0], admin)
        return {"task": task, "message": "Task created successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create task: {str(e)}"
        )


# Single task routes

@router.get("/{task_id}")
async def get_task(
    task_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get a single task by ID."""
    try:
        admin = get_supabase_admin()
        result = admin.table("tasks").select("*").eq("id", task_id).single().execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found"
            )

        task = result.data
        _assert_project_member(task["project_id"], current_user["id"], admin)
        return {"task": _enrich_task(task, admin)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch task: {str(e)}"
        )


@router.patch("/{task_id}")
async def update_task(
    task_id: str,
    payload: TaskUpdate,
    current_user: dict = Depends(get_current_user)
):
    """
    Update a task.
    - Admins/owners can update anything.
    - Assignee can update status only.
    - Creator can update everything except project_id.
    """
    try:
        admin = get_supabase_admin()

        existing = admin.table("tasks").select("*").eq("id", task_id).single().execute()
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found"
            )

        task       = existing.data
        user_id    = current_user["id"]
        project_id = task["project_id"]

        _assert_project_member(project_id, user_id, admin)

        # Determine permission level
        is_creator  = task["created_by"]  == user_id
        is_assignee = task["assignee_id"] == user_id

        is_admin_or_owner = False
        try:
            require_project_admin(project_id, user_id)
            is_admin_or_owner = True
        except HTTPException:
            pass

        can_edit_all = is_creator or is_admin_or_owner

        updates = {}

        if payload.title is not None:
            if not can_edit_all:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only task creator or project admin can edit title"
                )
            validate_non_empty(payload.title, "Task title")
            updates["title"] = payload.title.strip()

        if payload.description is not None:
            if not can_edit_all:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                    detail="Only task creator or project admin can edit description")
            updates["description"] = payload.description.strip()

        if payload.status is not None:
            # Assignee and creator can both update status
            if not can_edit_all and not is_assignee:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                    detail="You cannot change this task's status")
            updates["status"] = payload.status

        if payload.priority is not None:
            if not can_edit_all:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                    detail="Only task creator or project admin can change priority")
            updates["priority"] = payload.priority

        if payload.assignee_id is not None:
            if not can_edit_all:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                    detail="Only task creator or project admin can reassign tasks")
            # Validate assignee membership
            if payload.assignee_id:
                member_check = admin.table("project_members").select("id") \
                    .eq("project_id", project_id) \
                    .eq("user_id", payload.assignee_id).execute()
                owner_check = admin.table("projects").select("owner_id") \
                    .eq("id", project_id).single().execute()
                is_owner = (owner_check.data or {}).get("owner_id") == payload.assignee_id
                if not member_check.data and not is_owner:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                                        detail="Assignee must be a member of this project")
            updates["assignee_id"] = payload.assignee_id or None

        if payload.due_date is not None:
            if not can_edit_all:
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                                    detail="Only task creator or project admin can change due date")
            updates["due_date"] = payload.due_date.isoformat()

        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields provided to update"
            )

        updates["updated_at"] = "now()"
        result = admin.table("tasks").update(updates).eq("id", task_id).execute()
        if not result.data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

        task = _enrich_task(result.data[0], admin)
        return {"task": task, "message": "Task updated successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update task: {str(e)}"
        )


@router.delete("/{task_id}")
async def delete_task(
    task_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete a task. Project admin or owner only."""
    try:
        admin = get_supabase_admin()

        task = admin.table("tasks").select("project_id, created_by") \
            .eq("id", task_id).single().execute()
        if not task.data:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")

        project_id = task.data["project_id"]
        _assert_project_member(project_id, current_user["id"], admin)
        require_project_admin(project_id, current_user["id"])

        admin.table("tasks").delete().eq("id", task_id).execute()
        return {"message": "Task deleted successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete task: {str(e)}"
        )


# ── My Tasks ──────────────────────────────────────────────────────────────────

@router.get("/my/assigned")
async def my_assigned_tasks(current_user: dict = Depends(get_current_user)):
    """Return all tasks assigned to the current user across all projects."""
    try:
        admin = get_supabase_admin()
        result = admin.table("tasks").select("*") \
            .eq("assignee_id", current_user["id"]) \
            .order("due_date", desc=False, nullsfirst=False).execute()

        tasks = result.data or []
        enriched = []
        for t in tasks:
            project = admin.table("projects").select("name") \
                .eq("id", t["project_id"]).single().execute()
            t["project_name"] = project.data["name"] if project.data else "Unknown"
            enriched.append(_enrich_task(t, admin))

        return {"tasks": enriched, "total": len(enriched)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch assigned tasks: {str(e)}"
        )
