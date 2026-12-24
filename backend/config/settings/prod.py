"""
Production settings
"""
from config.env import env
from .base import *
from .database import build_database_config
from config.deployment import parse_public_origin

DEBUG = False

_PUBLIC_ORIGIN_VALUE = env("QJUDGE_PUBLIC_ORIGIN", "")
if not _PUBLIC_ORIGIN_VALUE:
    raise RuntimeError("QJUDGE_PUBLIC_ORIGIN must be set in production")
_PUBLIC_ORIGIN = parse_public_origin(_PUBLIC_ORIGIN_VALUE)
ALLOWED_HOSTS = [
    _PUBLIC_ORIGIN.hostname,
    *(["q-judge.com"] if FRONTEND_URL == "https://edu.q-judge.com" else []),
    "localhost",
    "127.0.0.1",
    "backend",
]

# =============================================================================
# Production Database Configuration
# =============================================================================
DATABASES['default'] = build_database_config(
    {
        'connect_timeout': 10,
        # TCP keepalive keeps the pgBouncer→Django socket alive through NAT.
        'keepalives': 1,
        'keepalives_idle': 30,
        'keepalives_interval': 10,
        'keepalives_count': 5,
        # PgBouncer has no TLS listener; the app-to-pgbouncer hop stays on the
        # Compose network, so sslmode is an app constant, not deployer input.
        # A `?sslmode=...` query in DATABASE_URL still overrides this (see
        # build_database_config, which merges URL query options over these
        # defaults).
        'sslmode': 'disable',
    },
)

if SECRET_KEY == "django-insecure-default-key-change-in-production":
    raise RuntimeError("SECRET_KEY must be set in production")

# Security settings. Explicit HTTP origins support private-network and initial
# deployment verification; HTTPS origins stay strict.
_PUBLIC_ORIGIN_USES_HTTPS = _PUBLIC_ORIGIN.url.startswith("https://")
SECURE_SSL_REDIRECT = _PUBLIC_ORIGIN_USES_HTTPS
SESSION_COOKIE_SECURE = _PUBLIC_ORIGIN_USES_HTTPS
CSRF_COOKIE_SECURE = _PUBLIC_ORIGIN_USES_HTTPS
JWT_AUTH_COOKIE_SECURE = _PUBLIC_ORIGIN_USES_HTTPS
SECURE_BROWSER_XSS_FILTER = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')

# HSTS settings
SECURE_HSTS_SECONDS = 31536000 if _PUBLIC_ORIGIN_USES_HTTPS else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = _PUBLIC_ORIGIN_USES_HTTPS
SECURE_HSTS_PRELOAD = _PUBLIC_ORIGIN_USES_HTTPS

# Email backend for production
EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
EMAIL_HOST = env('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = int(env('EMAIL_PORT', '587'))
EMAIL_USE_TLS = env("EMAIL_USE_TLS", "True").lower() in {"1", "true", "yes", "on"}
EMAIL_USE_SSL = env("EMAIL_USE_SSL", "False").lower() in {"1", "true", "yes", "on"}
EMAIL_TIMEOUT = int(env("EMAIL_TIMEOUT", "10"))
EMAIL_HOST_USER = env('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = env('EMAIL_HOST_PASSWORD', '')

# Logging
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '{levelname} {asctime} {module} {process:d} {thread:d} {message}',
            'style': '{',
        },
    },
    'handlers': {
        # Container logs only: the image has no log volume, and several worker
        # processes cannot safely rotate one shared file.
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'verbose',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'WARNING',
    },
    'loggers': {
        'qjudge.auth': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        'django': {
            'handlers': ['console'],
            'level': 'WARNING',
            'propagate': False,
        },
        'qjudge.requests': {
            'handlers': ['console'],
            'level': 'WARNING',
            'propagate': False,
        },
    },
}

# CORS and CSRF trust only the public origin.
CORS_ALLOWED_ORIGINS = [FRONTEND_URL]
CSRF_TRUSTED_ORIGINS = [FRONTEND_URL]

# Always use the profile packaged in the worker image, even when a host checkout
# path is configured. Refuse to boot if that image cannot enforce the allowlist.
from apps.judge.io_judge import load_seccomp

DOCKER_SECCOMP_PROFILE = BASE_DIR / "judge/seccomp_profiles/cpp.json"
REQUIRE_JUDGE_SECCOMP = True
load_seccomp(DOCKER_SECCOMP_PROFILE, required=True)
