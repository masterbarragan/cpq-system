"""price_book_entries

Slice 017: currencies (reference data, filled by the seed) and the prices of a price book.

Hand-edited after autogenerate and frozen: `list_price` is spelled out (NUMERIC(18, 4), and text
on SQLite, whose NUMERIC is a float) so that this revision does not depend on application code.

Postgres: row level security is enabled on both new tables, like 0002 does for the others. No-op
on SQLite.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-22 17:54:01.450828

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'currencies',
        sa.Column('code', sa.CHAR(length=3), nullable=False),
        sa.Column('name', sa.String(length=40), nullable=False),
        sa.Column('minor_units', sa.SmallInteger(), nullable=False),
        sa.CheckConstraint('minor_units BETWEEN 0 AND 4', name='ck_currencies_minor_units'),
        sa.PrimaryKeyConstraint('code'),
    )
    op.create_table(
        'price_book_entries',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('price_book_id', sa.Integer(), nullable=False),
        sa.Column('product_id', sa.Integer(), nullable=False),
        sa.Column('currency', sa.CHAR(length=3), nullable=False),
        sa.Column(
            'list_price',
            sa.Numeric(precision=18, scale=4).with_variant(sa.String(length=24), 'sqlite'),
            nullable=False,
        ),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('deactivated_at', sa.DateTime(), nullable=True),
        sa.CheckConstraint('list_price >= 0', name='ck_price_book_entries_list_price_nonneg'),
        sa.ForeignKeyConstraint(['currency'], ['currencies.code']),
        sa.ForeignKeyConstraint(['price_book_id'], ['price_books.id']),
        sa.ForeignKeyConstraint(['product_id'], ['products.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_price_book_entries_price_book_id', 'price_book_entries', ['price_book_id']
    )
    op.create_index(
        'ux_price_book_entries_book_product_currency',
        'price_book_entries',
        ['price_book_id', 'product_id', 'currency'],
        unique=True,
    )
    if op.get_bind().dialect.name == 'postgresql':
        op.execute("ALTER TABLE currencies ENABLE ROW LEVEL SECURITY")
        op.execute("ALTER TABLE price_book_entries ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index(
        'ux_price_book_entries_book_product_currency', table_name='price_book_entries'
    )
    op.drop_index('ix_price_book_entries_price_book_id', table_name='price_book_entries')
    op.drop_table('price_book_entries')
    op.drop_table('currencies')
