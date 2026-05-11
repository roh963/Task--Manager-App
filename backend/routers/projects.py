from fastapi import APIRouter, Depends, HTTPException, status
from middleware.auth_middleware import get_current_user, require_project_admin
from database import get_supabase_admin
from schemas import ProjectCreate, ProjectUpdate, AddMemberRequest, UpdateMemberRoleRequest
from utils.validators import validate_non_empty

router = APIRouter(prefix="/projects", tags=["Projects"])


# Helpers

def _assert_member(project_id: str, user_id: str, admin=None):
    """Raise 403 if user is not a member or owner of the project."""
    if admin is None:
        admin = get_supabase_admin()
    try:
        owner = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if owner.data and owner.data["owner_id"] == user_id:
            return  # owner always has access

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


# Project routes

@router.get("")
async def list_projects(current_user: dict = Depends(get_current_user)):
    """Return all projects where the current user is owner or member."""
    try:
        admin = get_supabase_admin()
        user_id = current_user["id"]

        # Get project IDs the user is a member of
        memberships = admin.table("project_members").select("project_id") \
            .eq("user_id", user_id).execute()
        member_ids = [m["project_id"] for m in (memberships.data or [])]

        # Projects
        owned = admin.table("projects").select("*") \
            .eq("owner_id", user_id).execute()

        # Projects
        member_projects = []
        if member_ids:
            mp = admin.table("projects").select("*") \
                .in_("id", member_ids) \
                .neq("owner_id", user_id).execute()
            member_projects = mp.data or []

        all_projects = (owned.data or []) + member_projects

        # Enrich each project with member count + task stats
        enriched = []
        for project in all_projects:
            pid = project["id"]

            members_res = admin.table("project_members").select("id") \
                .eq("project_id", pid).execute()
            project["member_count"] = len(members_res.data or [])

            tasks_res = admin.table("tasks").select("status") \
                .eq("project_id", pid).execute()
            tasks = tasks_res.data or []
            project["task_count"] = len(tasks)
            project["done_count"] = sum(1 for t in tasks if t["status"] == "done")
            project["is_owner"]   = project["owner_id"] == user_id

            enriched.append(project)

        return {"projects": enriched, "total": len(enriched)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch projects: {str(e)}"
        )


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    current_user: dict = Depends(get_current_user)
):
    """Create a new project. The creator becomes owner + admin member."""
    try:
        validate_non_empty(payload.name, "Project name")
        admin = get_supabase_admin()

        project_data = {
            "name":        payload.name.strip(),
            "description": payload.description.strip() if payload.description else None,
            "owner_id":    current_user["id"],
            "status":      "active"
        }

        result = admin.table("projects").insert(project_data).execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Failed to create project"
            )

        project = result.data[0]
        project["member_count"] = 1   # owner auto-added by DB trigger
        project["task_count"]   = 0
        project["done_count"]   = 0
        project["is_owner"]     = True

        return {"project": project, "message": "Project created successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create project: {str(e)}"
        )


@router.get("/{project_id}")
async def get_project(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Get single project details (members must have access)."""
    try:
        admin = get_supabase_admin()
        _assert_member(project_id, current_user["id"], admin)

        result = admin.table("projects").select("*") \
            .eq("id", project_id).single().execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found"
            )

        project = result.data
        project["is_owner"] = project["owner_id"] == current_user["id"]
        return {"project": project}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch project: {str(e)}"
        )


@router.patch("/{project_id}")
async def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: dict = Depends(get_current_user)
):
    """Update a project. Only the owner or a project admin can update it."""
    try:
        admin = get_supabase_admin()
        require_project_admin(project_id, current_user["id"])

        updates = {}
        if payload.name is not None:
            validate_non_empty(payload.name, "Project name")
            updates["name"] = payload.name.strip()
        if payload.description is not None:
            updates["description"] = payload.description.strip()
        if payload.status is not None:
            updates["status"] = payload.status

        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields provided to update"
            )

        updates["updated_at"] = "now()"

        result = admin.table("projects").update(updates) \
            .eq("id", project_id).execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found"
            )

        return {"project": result.data[0], "message": "Project updated successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update project: {str(e)}"
        )


@router.delete("/{project_id}", status_code=status.HTTP_200_OK)
async def delete_project(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Delete a project. Only the owner can delete it."""
    try:
        admin = get_supabase_admin()

        project = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if not project.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Project not found"
            )
        if project.data["owner_id"] != current_user["id"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the project owner can delete this project"
            )

        admin.table("projects").delete().eq("id", project_id).execute()
        return {"message": "Project deleted successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete project: {str(e)}"
        )


# Member routes

@router.get("/{project_id}/members")
async def list_members(
    project_id: str,
    current_user: dict = Depends(get_current_user)
):
    """List all members of a project."""
    try:
        admin = get_supabase_admin()
        _assert_member(project_id, current_user["id"], admin)

        members_res = admin.table("project_members") \
            .select("id, role, joined_at, user_id") \
            .eq("project_id", project_id).execute()

        members = members_res.data or []

        # Fetch profile details for each member
        enriched = []
        for m in members:
            profile = admin.table("profiles").select("id, full_name, email, avatar_url") \
                .eq("id", m["user_id"]).single().execute()
            if profile.data:
                enriched.append({
                    **m,
                    "full_name":  profile.data["full_name"],
                    "email":      profile.data["email"],
                    "avatar_url": profile.data.get("avatar_url"),
                })

        return {"members": enriched, "total": len(enriched)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch members: {str(e)}"
        )


@router.post("/{project_id}/members", status_code=status.HTTP_201_CREATED)
async def add_member(
    project_id: str,
    payload: AddMemberRequest,
    current_user: dict = Depends(get_current_user)
):
    """Add a user to a project by email. Project admin or owner only."""
    try:
        admin = get_supabase_admin()
        require_project_admin(project_id, current_user["id"])

        # Resolve email to profile.
        profile = admin.table("profiles").select("id, full_name, email") \
            .eq("email", str(payload.email).lower()).single().execute()
        if not profile.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No user found with that email address"
            )

        target_id = profile.data["id"]

        # Prevent duplicate membership
        existing = admin.table("project_members").select("id") \
            .eq("project_id", project_id).eq("user_id", target_id).execute()
        if existing.data:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User is already a member of this project"
            )

        # Prevent adding the owner again
        project = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if project.data and project.data["owner_id"] == target_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User is the project owner and is already a member"
            )

        result = admin.table("project_members").insert({
            "project_id": project_id,
            "user_id":    target_id,
            "role":       payload.role
        }).execute()

        return {
            "message": f"{profile.data['full_name']} added to project",
            "member":  result.data[0] if result.data else {}
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to add member: {str(e)}"
        )


@router.patch("/{project_id}/members/{member_id}")
async def update_member_role(
    project_id: str,
    member_id: str,
    payload: UpdateMemberRoleRequest,
    current_user: dict = Depends(get_current_user)
):
    """Change a member's role. Project admin or owner only."""
    try:
        admin = get_supabase_admin()
        require_project_admin(project_id, current_user["id"])

        result = admin.table("project_members").update({"role": payload.role}) \
            .eq("id", member_id).eq("project_id", project_id).execute()
        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Member not found"
            )

        return {"message": "Member role updated", "member": result.data[0]}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update member role: {str(e)}"
        )


@router.delete("/{project_id}/members/{member_id}")
async def remove_member(
    project_id: str,
    member_id: str,
    current_user: dict = Depends(get_current_user)
):
    """Remove a member. Admins and owners can remove anyone; members can remove themselves."""
    try:
        admin = get_supabase_admin()

        # Fetch the membership row first
        membership = admin.table("project_members").select("user_id, role") \
            .eq("id", member_id).eq("project_id", project_id).single().execute()
        if not membership.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Member not found"
            )

        is_self = membership.data["user_id"] == current_user["id"]

        # Allow self-removal OR admin/owner removal
        if not is_self:
            require_project_admin(project_id, current_user["id"])

        # Owners cannot be removed via this endpoint
        project = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if project.data and project.data["owner_id"] == membership.data["user_id"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Project owner cannot be removed. Transfer ownership first."
            )

        admin.table("project_members").delete().eq("id", member_id).execute()
        return {"message": "Member removed successfully"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to remove member: {str(e)}"
        )
