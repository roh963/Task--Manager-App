from fastapi import HTTPException, status


def decode_token(token: str) -> dict:
    """
    This helper is no longer used directly. Auth middleware verifies tokens with Supabase.
    It remains only for backward compatibility.
    """
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No token provided"
        )
    # Token validation now happens in auth_middleware via supabase.auth.get_user().
    return {"token": token}
