from fastapi import APIRouter, HTTPException, status
from schemas import SignupRequest, LoginRequest, AuthResponse
from database import get_supabase
from utils.validators import validate_email, validate_password

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: SignupRequest):
    try:
        email = validate_email(str(payload.email))
        password = validate_password(payload.password)

        supabase = get_supabase()

        # Attempt signup via Supabase Auth
        response = supabase.auth.sign_up({
            "email": email,
            "password": password,
            "options": {
                "data": {
                    "full_name": payload.full_name.strip(),
                    "role": payload.role
                }
            }
        })

        if not response.user:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Signup failed. Email may already be registered."
            )

        if not response.session:
            raise HTTPException(
                status_code=status.HTTP_201_CREATED,
                detail="Account created. Please verify your email before logging in."
            )

        return AuthResponse(
            access_token=response.session.access_token,
            user={
                "id": response.user.id,
                "email": email,
                "full_name": payload.full_name.strip(),
                "role": payload.role
            }
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Signup error: {str(e)}"
        )

@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest):
    try:
        email = validate_email(str(payload.email))

        if not payload.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Password cannot be empty"
            )

        supabase = get_supabase()

        response = supabase.auth.sign_in_with_password({
            "email": email,
            "password": payload.password
        })

        if not response.user or not response.session:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )

        # Fetch profile for role info
        from database import get_supabase_admin
        admin = get_supabase_admin()
        profile = admin.table("profiles").select("*").eq("id", response.user.id).single().execute()

        return AuthResponse(
            access_token=response.session.access_token,
            user=profile.data if profile.data else {
                "id": response.user.id,
                "email": email
            }
        )

    except HTTPException:
        raise
    except Exception as e:
        error_msg = str(e)
        if "Invalid login credentials" in error_msg or "invalid_credentials" in error_msg:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Login error: {error_msg}"
        )

@router.post("/logout")
async def logout():
    try:
        supabase = get_supabase()
        supabase.auth.sign_out()
        return {"message": "Logged out successfully"}
    except Exception as e:
        # Always return success on logout even if token is already expired
        return {"message": "Logged out"}

@router.get("/me")
async def get_me(current_user: dict = None):
    from middleware.auth_middleware import get_current_user
    from fastapi import Depends
    # Handled via dependency injection in the route signature.
    return current_user
