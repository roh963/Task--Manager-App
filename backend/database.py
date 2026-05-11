from supabase import create_client, Client
from config import settings

_supabase_client: Client = None
_supabase_admin_client: Client = None

def get_supabase() -> Client:
    global _supabase_client
    if _supabase_client is None:
        try:
            _supabase_client = create_client(settings.SUPABASE_URL, settings.SUPABASE_KEY)
        except Exception as e:
            raise RuntimeError(f"Failed to initialize Supabase client: {str(e)}")
    return _supabase_client

def get_supabase_admin() -> Client:
    """Admin client bypasses RLS. Use only for server-side privileged operations."""
    global _supabase_admin_client
    if _supabase_admin_client is None:
        try:
            _supabase_admin_client = create_client(
                settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY
            )
        except Exception as e:
            raise RuntimeError(f"Failed to initialize Supabase admin client: {str(e)}")
    return _supabase_admin_client
