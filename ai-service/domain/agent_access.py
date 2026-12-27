"""The verified OAuth subject is the local teacher's immutable user ID."""
import os

from domain.models import Principal


class AgentAccessDenied(PermissionError):
    pass


def agent_enabled(principal: Principal) -> bool:
    subjects = {item.strip() for item in os.getenv("AI_AGENT_TEACHERS", "").split(",") if item.strip()}
    return "*" in subjects or principal.subject in subjects


def require_agent_access(principal: Principal) -> None:
    if not agent_enabled(principal):
        raise AgentAccessDenied()
