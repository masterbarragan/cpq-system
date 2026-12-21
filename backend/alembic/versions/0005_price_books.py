"""price_books

Slice 015: named price lists with validity dates. No currency and no money on the book.

The unique index on lower(name) is written by hand (autogenerate skips expression indexes).
Postgres: row level security is enabled on the new table, like 0002 does for the others (the Data
API lock-down must not depend on Supabase's event trigger). No-op on SQLite.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-21 16:37:18.242849

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'price_books',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=60), nullable=False),
        sa.Column('valid_from', sa.Date(), nullable=False),
        sa.Column('valid_to', sa.Date(), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('deactivated_at', sa.DateTime(), nullable=True),
        sa.CheckConstraint(
            'valid_to IS NULL OR valid_to >= valid_from', name='ck_price_books_validity'
        ),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ux_price_books_name_ci', 'price_books', [sa.text('lower(name)')], unique=True)
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TABLE price_books ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index('ux_price_books_name_ci', table_name='price_books')
    op.drop_table('price_books')
