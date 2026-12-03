"""category_status

Slice 007: categories get is_active, updated_at and deactivated_at.

PostgreSQL: plain ALTER TABLE statements (row level security stays enabled, the functional unique
index is untouched). Old rows get is_active = true and updated_at = created_at.

SQLite: ADD COLUMN for the columns that need no table rebuild, then one batch rebuild to make
updated_at NOT NULL. Alembic's batch mode copies the table and drops the old one, and reflection
skips expression indexes, so the rebuild silently loses ux_categories_name_ci. It is therefore
created again explicitly after every rebuild (upgrade and downgrade). products is not rebuilt, so
its foreign key to categories stays intact.

The previous app version only reads categories.id and categories.name, so it keeps working while
this migration is applied under it.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-03 09:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX = 'ux_categories_name_ci'


def _create_name_index() -> None:
    op.execute(f"CREATE UNIQUE INDEX IF NOT EXISTS {INDEX} ON categories (lower(name))")


def upgrade() -> None:
    op.add_column(
        'categories',
        sa.Column('is_active', sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column('categories', sa.Column('deactivated_at', sa.DateTime(), nullable=True))
    op.add_column('categories', sa.Column('updated_at', sa.DateTime(), nullable=True))
    op.execute("UPDATE categories SET updated_at = created_at")

    if op.get_bind().dialect.name == 'postgresql':
        op.alter_column(
            'categories', 'updated_at', existing_type=sa.DateTime(), nullable=False
        )
        return

    with op.batch_alter_table('categories', recreate='always') as batch:
        batch.alter_column('updated_at', existing_type=sa.DateTime(), nullable=False)
    _create_name_index()


def downgrade() -> None:
    if op.get_bind().dialect.name == 'postgresql':
        op.drop_column('categories', 'deactivated_at')
        op.drop_column('categories', 'updated_at')
        op.drop_column('categories', 'is_active')
        return

    with op.batch_alter_table('categories', recreate='always') as batch:
        batch.drop_column('deactivated_at')
        batch.drop_column('updated_at')
        batch.drop_column('is_active')
    _create_name_index()
