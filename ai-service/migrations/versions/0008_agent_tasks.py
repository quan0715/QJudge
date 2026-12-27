"""Give background tasks private threads outside the unique main conversation."""

from alembic import op

revision = "0008_agent_tasks"
down_revision = "0007_agent_sessions"
branch_labels = None
depends_on = None


def _allow(kinds):
    name = op.f("ck_sessions_kind")
    op.drop_constraint(name, "sessions", schema="ai", type_="check")
    op.create_check_constraint(name, "sessions", kinds, schema="ai")


def upgrade():
    _allow("kind IN ('chat', 'agent', 'task')")


def downgrade():
    # Never expose private tasks as general chat on rollback. Older versions
    # exclude archived agents both from the singleton index and from chat.
    op.execute("UPDATE ai.sessions SET kind = 'agent', archived_at = now() WHERE kind = 'task'")
    _allow("kind IN ('chat', 'agent')")
