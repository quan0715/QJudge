"""Give each owner at most one active agent conversation.

Downgrading keeps every row, so agent conversations, archived ones included,
reappear in the chat panel's session list.
"""

from alembic import op
import sqlalchemy as sa

revision = "0007_agent_sessions"
down_revision = "0006_message_stream_tail"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "sessions",
        sa.Column("kind", sa.Text(), nullable=False, server_default="chat"),
        schema="ai",
    )
    op.add_column(
        "sessions",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        schema="ai",
    )
    op.create_check_constraint(
        op.f("ck_sessions_kind"),
        "sessions",
        "kind IN ('chat', 'agent')",
        schema="ai",
    )
    op.create_index(
        "uq_sessions_active_agent",
        "sessions",
        ["owner_issuer", "owner_subject"],
        unique=True,
        schema="ai",
        postgresql_where=sa.text("kind = 'agent' AND archived_at IS NULL"),
    )


def downgrade():
    op.drop_index("uq_sessions_active_agent", table_name="sessions", schema="ai")
    op.drop_constraint(op.f("ck_sessions_kind"), "sessions", schema="ai", type_="check")
    op.drop_column("sessions", "archived_at", schema="ai")
    op.drop_column("sessions", "kind", schema="ai")
