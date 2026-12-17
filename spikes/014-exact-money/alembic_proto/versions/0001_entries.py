"""entries (hand-edited from autogenerate: frozen type, no app import)

Revision ID: 0001
Revises:
"""
from alembic import op
import sqlalchemy as sa

revision = '0001'
down_revision = None

def upgrade() -> None:
    op.create_table('price_book_entries',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('currency', sa.String(length=3), nullable=False),
    sa.Column('list_price', sa.Numeric(precision=18, scale=4).with_variant(sa.String(length=24), 'sqlite'), nullable=False),
    sa.CheckConstraint('list_price >= 0', name='ck_entries_price_nonneg'),
    sa.PrimaryKeyConstraint('id')
    )

def downgrade() -> None:
    op.drop_table('price_book_entries')
