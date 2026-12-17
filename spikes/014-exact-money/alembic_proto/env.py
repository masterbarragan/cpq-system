import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from alembic import context
import sqlalchemy as sa
from models import Base
cfg = context.config
def run():
    e = sa.create_engine(os.environ["PROTO_URL"])
    with e.connect() as c:
        context.configure(connection=c, target_metadata=Base.metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
run()
