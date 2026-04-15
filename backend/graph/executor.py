"""
Sandboxed code executor.

Writes generated Python code to a temp file, runs it in a subprocess with a
timeout, and parses the ANALYSIS_RESULTS JSON printed to stdout.
"""
import asyncio
import json
import logging
import os
import subprocess
import sys
import traceback
from typing import Optional

logger = logging.getLogger("analysis.executor")

RESULT_MARKER = "ANALYSIS_RESULTS:"


def _run_subprocess(code_path: str, output_dir: str, timeout: int) -> subprocess.CompletedProcess:
    """Blocking subprocess run — called from an executor thread."""
    return subprocess.run(
        [sys.executable, code_path],
        capture_output=True,
        text=True,
        timeout=timeout,
        cwd=output_dir,
        env={**os.environ, "MPLBACKEND": "Agg"},
    )


async def execute_code(
    code: str,
    output_dir: str,
    timeout_sec: int = 90,
) -> tuple[bool, dict, str]:
    """
    Execute generated Python code in a sandboxed subprocess.

    Returns:
        (success: bool, results: dict, error_log: str)

    results keys on success: statistics, chart_files, summary
    """
    code_path = os.path.join(output_dir, "_analysis_code.py")
    with open(code_path, "w", encoding="utf-8") as f:
        f.write(code)

    loop = asyncio.get_event_loop()
    try:
        proc: subprocess.CompletedProcess = await loop.run_in_executor(
            None,
            _run_subprocess,
            code_path,
            output_dir,
            timeout_sec,
        )
    except subprocess.TimeoutExpired:
        return False, {}, f"ExecutionTimeoutError: Code exceeded {timeout_sec}s time limit."
    except Exception as exc:
        return False, {}, f"SubprocessError: {exc}\n{traceback.format_exc()}"

    stdout = proc.stdout or ""
    stderr = proc.stderr or ""

    # Find the ANALYSIS_RESULTS line in stdout
    result_line = next(
        (ln for ln in stdout.splitlines() if ln.startswith(RESULT_MARKER)),
        None,
    )

    if proc.returncode != 0 or result_line is None:
        error = stderr or f"Exit code {proc.returncode}\nstdout:\n{stdout[:1000]}"
        logger.warning("Execution failed:\n%s", error[:600])
        return False, {}, error

    try:
        payload = json.loads(result_line[len(RESULT_MARKER):])
    except json.JSONDecodeError as exc:
        return False, {}, f"JSON parse error in ANALYSIS_RESULTS: {exc}\nLine: {result_line[:300]}"

    # Verify chart files actually exist
    chart_files = [p for p in payload.get("chart_files", []) if os.path.isfile(p)]
    payload["chart_files"] = chart_files

    logger.info("Execution succeeded. Charts: %d, Stats keys: %d",
                len(chart_files), len(payload.get("statistics", {})))
    return True, payload, ""
