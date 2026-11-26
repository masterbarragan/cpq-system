"""enable_rls

Postgres only: explicit ENABLE ROW LEVEL SECURITY on every table in public, so the lock-down does
not depend on Supabase's ensure_rls event trigger. No-op on SQLite. Every later migration that
creates a table must enable RLS too (a pytest guard checks it).

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-26 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op

revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("categories", "products", "alembic_version")


def upgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
