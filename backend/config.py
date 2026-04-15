import os
from dotenv import load_dotenv

load_dotenv()

OPENAI_API_KEY   = os.getenv("OPENAI_API_KEY", "")
MODEL            = os.getenv("MODEL", "gpt-4o")
MAX_RETRIES      = int(os.getenv("MAX_RETRIES", "3"))
MAX_FILE_MB      = int(os.getenv("MAX_FILE_SIZE_MB", "50"))
EXEC_TIMEOUT_SEC = int(os.getenv("EXEC_TIMEOUT_SEC", "90"))

# Email (SMTP)
SMTP_HOST     = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT     = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER     = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM     = os.getenv("SMTP_FROM", SMTP_USER)
SMTP_MOCK     = os.getenv("SMTP_MOCK", "true").lower() == "true"   # saves HTML to disk in dev
