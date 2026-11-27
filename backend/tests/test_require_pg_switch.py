"""The CPQ_REQUIRE_PG_TESTS switch: postgres tests skip by default, fail when CI requires them."""

import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
TARGET = "tests/test_postgres.py"
MESSAGE = "CPQ_REQUIRE_PG_TESTS=1 but CPQ_TEST_POSTGRES_URL is not set"


def run_pytest(**env: str) -> subprocess.CompletedProcess[str]:
    child_env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("CPQ_TEST_POSTGRES_URL", "CPQ_REQUIRE_PG_TESTS")
    }
    child_env.update(env)
    return subprocess.run(
        [sys.executable, "-m", "pytest", TARGET, "-m", "postgres", "-q", "-p", "no:cacheprovider"],
        cwd=BACKEND_DIR,
        env=child_env,
        capture_output=True,
        text=True,
        check=False,
    )


def test_postgres_tests_skip_when_switch_is_unset() -> None:
    result = run_pytest()
    assert result.returncode == 0, result.stdout
    assert "skipped" in result.stdout
    assert "failed" not in result.stdout


def test_postgres_tests_fail_when_required_and_url_missing() -> None:
    result = run_pytest(CPQ_REQUIRE_PG_TESTS="1")
    assert result.returncode != 0
    assert MESSAGE in result.stdout
    assert "skipped" not in result.stdout
