"""Join the voice cloning and social login branches; no schema change of its own.

Both were written from c9e202100001. A merge point lets a database that already
applied either one pick up the other instead of treating itself as up to date.
"""

revision = "f3e203000003"
down_revision = ("d1e203000001", "e2e203000002")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
