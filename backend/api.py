"""
Agentic Data Analysis Platform — FastAPI backend.

Endpoints:
  POST /analyze              → multipart: csv file + email + optional query
                               returns immediately with job_id (202)
  GET  /stream/{job_id}      → SSE stream of the full LangGraph pipeline
  GET  /health               → liveness probe
"""
import asyncio
import json
import logging
import os
import sys
import tempfile
import uuid
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(name)-32s  %(levelname)s  %(message)s",
)
logger = logging.getLogger("analysis.api")

# ── In-memory job registry ──────────────────────────────────────────────────────
# Maps job_id → asyncio.Queue.  In production, replace with Redis pub/sub.
_job_queues: dict[str, asyncio.Queue] = {}

app = FastAPI(title="Agentic Data Analysis Platform", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5176", "http://127.0.0.1:5176"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Helpers ────────────────────────────────────────────────────────────────────

def _validate_email(email: str) -> bool:
    return "@" in email and "." in email.split("@")[-1]


# ── Endpoints ──────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"ok": True}


@app.get("/chart/{job_id}/{filename}")
async def serve_chart(job_id: str, filename: str):
    """Serve a generated chart image for a completed job."""
    import re
    if not re.match(r'^[a-zA-Z0-9_\-]+$', job_id):
        raise HTTPException(status_code=400, detail="Invalid job id")
    if not re.match(r'^[a-zA-Z0-9_\-\.]+\.png$', filename):
        raise HTTPException(status_code=400, detail="Invalid filename")

    # Scan temp dirs for the job's output directory
    import glob as _glob
    pattern = os.path.join(tempfile.gettempdir(), f"analysis_{job_id}_*", filename)
    matches = _glob.glob(pattern)
    if not matches:
        raise HTTPException(status_code=404, detail="Chart not found")
    return FileResponse(matches[0], media_type="image/png")


@app.post("/analyze", status_code=202)
async def analyze(
    file:  UploadFile = File(...),
    email: str        = Form(...),
    query: str        = Form(""),
):
    """
    Accept CSV upload, launch pipeline as asyncio background task.
    Returns immediately with job_id — results delivered by email.
    """
    from config import MAX_FILE_MB

    # Validate
    if not _validate_email(email.strip()):
        raise HTTPException(status_code=422, detail="Invalid email address.")
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=422, detail="Only CSV files are supported.")

    content = await file.read()
    if len(content) > MAX_FILE_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File exceeds {MAX_FILE_MB} MB limit.")
    if len(content) < 10:
        raise HTTPException(status_code=422, detail="File appears to be empty.")

    # Create job
    job_id     = uuid.uuid4().hex[:10]
    output_dir = tempfile.mkdtemp(prefix=f"analysis_{job_id}_")
    csv_path   = os.path.join(output_dir, file.filename)

    with open(csv_path, "wb") as f:
        f.write(content)

    # Wire up the SSE queue
    queue: asyncio.Queue = asyncio.Queue()
    _job_queues[job_id] = queue

    # Launch pipeline (non-blocking)
    from graph.pipeline import run_analysis_pipeline
    asyncio.create_task(
        run_analysis_pipeline(
            job_id=job_id,
            csv_path=csv_path,
            output_dir=output_dir,
            user_email=email.strip(),
            user_query=query.strip(),
            queue=queue,
        )
    )

    logger.info("Job %s started — %s bytes, email=%s", job_id, len(content), email)
    return {
        "job_id":   job_id,
        "filename": file.filename,
        "message":  "Analysis started. Results will be delivered to your email.",
    }


@app.get("/stream/{job_id}")
async def stream(job_id: str):
    """SSE endpoint — streams pipeline events for the given job."""
    if job_id not in _job_queues:
        raise HTTPException(status_code=404, detail="Job not found or already completed.")

    queue = _job_queues[job_id]

    async def event_gen():
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=300.0)
                except asyncio.TimeoutError:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Pipeline timed out'})}\n\n"
                    return

                if "_done" in event:
                    yield f"data: {json.dumps({'type': 'pipeline_done'})}\n\n"
                    break

                yield f"data: {json.dumps(event)}\n\n"
        finally:
            _job_queues.pop(job_id, None)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control":               "no-cache",
            "X-Accel-Buffering":           "no",
            "Access-Control-Allow-Origin": "*",
        },
    )
