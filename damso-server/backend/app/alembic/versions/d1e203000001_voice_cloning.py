"""Consented voice samples and synthesized story readings; sharing stays opt-in."""

from alembic import op
import sqlalchemy as sa

revision = "d1e203000001"
down_revision = "c9e202100001"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "answer",
        sa.Column("share_voice", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.alter_column("answer", "share_voice", server_default=None)
    op.create_table(
        "voiceprofile",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("consented_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=False),
        sa.Column("sample_text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "storyspeech",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("answer_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("text_hash", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("error_code", sa.String(length=40), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'ready', 'failed')",
            name="ck_storyspeech_status",
        ),
        sa.ForeignKeyConstraint(["answer_id"], ["answer.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("answer_id"),
    )
    op.create_index("ix_storyspeech_author_id", "storyspeech", ["author_id"])


def downgrade():
    op.drop_index("ix_storyspeech_author_id", table_name="storyspeech")
    op.drop_table("storyspeech")
    op.drop_table("voiceprofile")
    op.drop_column("answer", "share_voice")
