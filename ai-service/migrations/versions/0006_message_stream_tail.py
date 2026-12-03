"""Keep in-progress text separate from the large assistant message snapshot."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006_message_stream_tail"
down_revision = "0005_drop_batch_finalization"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("messages", sa.Column("stream_tail", JSONB(), nullable=True), schema="ai")


def downgrade():
    op.execute("""
        UPDATE ai.messages
        SET content = content || (stream_tail->>'content'),
            metadata = metadata || (stream_tail->'metadata') ||
                CASE WHEN (stream_tail->'metadata') ? 'thinking'
                     THEN jsonb_build_object('thinking',
                         coalesce(metadata->>'thinking', '') ||
                         (stream_tail->'metadata'->>'thinking'))
                     ELSE '{}'::jsonb END
        WHERE stream_tail IS NOT NULL
    """)
    op.drop_column("messages", "stream_tail", schema="ai")
