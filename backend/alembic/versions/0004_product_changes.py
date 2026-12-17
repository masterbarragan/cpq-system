"""product_changes

Slice 008: append-only log of changes to a product's sku, name, category and is_active.

Postgres: row level security is enabled on the new table, like 0002 does for the others (the Data
API lock-down must not depend on Supabase's event trigger). No-op on SQLite.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-17 09:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0004'
down_revision: Union[str, Sequence[str], None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'product_changes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('product_id', sa.Integer(), nullable=False),
        sa.Column('field', sa.String(length=20), nullable=False),
        sa.Column('old_value', sa.String(length=120), nullable=False),
        sa.Column('new_value', sa.String(length=120), nullable=False),
        sa.Column('changed_at', sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "field IN ('sku', 'name', 'category', 'is_active')", name='ck_product_changes_field'
        ),
        sa.ForeignKeyConstraint(['product_id'], ['products.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_product_changes_product_id_changed_at',
        'product_changes',
        ['product_id', 'changed_at'],
        unique=False,
    )
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TABLE product_changes ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index('ix_product_changes_product_id_changed_at', table_name='product_changes')
    op.drop_table('product_changes')
