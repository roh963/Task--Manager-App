from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from database import get_supabase_admin, get_supabase

security = HTTPBearer()


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
) -> dict:
    """
    Verify the token with Supabase auth.get_user().
    JWT_SECRET decoding is not needed because Supabase verifies the token.
    """
    token = credentials.credentials

    try:
        # Verify the token with Supabase.
        supabase = get_supabase()
        user_response = supabase.auth.get_user(token)

        if not user_response or not user_response.user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired token"
            )

        user_id = user_response.user.id

    except HTTPException:
        raise
    except Exception as e:
        error_msg = str(e)
        if "invalid" in error_msg.lower() or "expired" in error_msg.lower():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired token"
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token verification failed"
        )

    # Fetch the profile with the admin client.
    try:
        admin = get_supabase_admin()
        result = admin.table("profiles").select("*") \
            .eq("id", user_id).single().execute()

        if not result.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User profile not found. Please signup again."
            )

        return result.data

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Profile fetch error: {str(e)}"
        )


async def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """Global admin role required."""
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin role required"
        )
    return current_user


def require_project_admin(project_id: str, user_id: str) -> None:
    """Check if user is admin or owner of a specific project."""
    from database import get_supabase_admin
    admin = get_supabase_admin()
    try:
        # Owner check
        project = admin.table("projects").select("owner_id") \
            .eq("id", project_id).single().execute()
        if project.data and project.data["owner_id"] == user_id:
            return  # Owners are always allowed.

        # Project admin check
        membership = admin.table("project_members") \
            .select("role") \
            .eq("project_id", project_id) \
            .eq("user_id", user_id) \
            .single().execute()

        if not membership.data or membership.data["role"] != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Project admin role required"
            )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Role check error: {str(e)}"
        )
