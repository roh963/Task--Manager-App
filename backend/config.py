import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))

class Settings:
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_KEY: str = os.getenv("SUPABASE_KEY", "")
    SUPABASE_SERVICE_KEY: str = os.getenv("SUPABASE_SERVICE_KEY", "")
    JWT_SECRET: str = os.getenv("JWT_SECRET", "not-needed")
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:8000")
    ALGORITHM: str = "HS256"
    VERSION: str = "1.0.0"

    def validate(self):
        missing = [k for k, v in {
            "SUPABASE_URL": self.SUPABASE_URL,
            "SUPABASE_KEY": self.SUPABASE_KEY,
            "SUPABASE_SERVICE_KEY": self.SUPABASE_SERVICE_KEY
        }.items() if not v]
        if missing:
            raise ValueError(f"Missing environment variables: {', '.join(missing)}")

settings = Settings()
