"""Social identities and short-lived OAuth state; existing email users remain intact."""

from alembic import op
import sqlalchemy as sa

revision = "e2e203000002"
down_revision = "c9e202100001"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("user", "email", nullable=True)
    op.add_column(
        "user",
        sa.Column(
            "password_enabled", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
    )
    op.alter_column("user", "password_enabled", server_default=None)
    op.create_table(
        "socialidentity",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("user.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("provider", "subject", name="uq_social_provider_subject"),
        sa.UniqueConstraint("user_id", "provider", name="uq_social_user_provider"),
    )
    op.create_index("ix_socialidentity_user_id", "socialidentity", ["user_id"])
    op.create_table(
        "socialattempt",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("provider", sa.String(16), nullable=False),
        sa.Column("state_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("challenge", sa.String(43), nullable=False),
        sa.Column("redirect_uri", sa.String(500), nullable=False),
        sa.Column(
            "link_user_id", sa.Uuid(), sa.ForeignKey("user.id", ondelete="CASCADE")
        ),
        sa.Column("token_version", sa.Integer()),
        sa.Column("callback_used", sa.Boolean(), nullable=False),
        sa.Column("ticket_hash", sa.String(64), unique=True),
        sa.Column("subject", sa.String(255)),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("email", sa.String(255)),
        sa.Column("consumed", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_socialattempt_expires_at", "socialattempt", ["expires_at"])


def downgrade():
    # Downgrading would discard social-only users' ability to log in.
    raise RuntimeError("Export/migrate social accounts before downgrading social login")
