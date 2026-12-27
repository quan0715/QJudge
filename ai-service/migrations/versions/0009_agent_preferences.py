"""Store opt-in teacher instructions outside the conversation."""
from alembic import op
import sqlalchemy as sa

revision = "0009_agent_preferences"
down_revision = "0008_agent_tasks"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "agent_preferences",
        sa.Column("owner_issuer", sa.String(255), primary_key=True),
        sa.Column("owner_subject", sa.String(255), primary_key=True),
        sa.Column("instructions", sa.Text(), nullable=False, server_default=""),
        schema="ai",
    )


def downgrade():
    op.drop_table("agent_preferences", schema="ai")
