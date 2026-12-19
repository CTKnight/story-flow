"""Local API and optional static build for the storyline editor."""

import asyncio
import multiprocessing
from concurrent.futures import ProcessPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from .project import InputError, import_project, read_json, validate_project

ROOT = Path(__file__).resolve().parents[1]
MAX_BODY = 8 * 1024 * 1024


@asynccontextmanager
async def lifespan(app):
    # One persistent worker keeps layout caches warm, isolates numerical work
    # from the API loop and bounds the number of simultaneous QP solves.
    with ProcessPoolExecutor(1, mp_context=multiprocessing.get_context("spawn")) as pool:
        app.state.pool = pool
        yield
        app.state.pool = None


app = FastAPI(title="Storyline Studio", lifespan=lifespan, docs_url=None, redoc_url=None)


def error(exc, revision=None, status=422):
    return JSONResponse(status_code=status, content={
        "reason": str(exc),
        "revision": revision,
        "conflictingEditIds": getattr(exc, "conflictingEditIds", []),
        "actorIds": getattr(exc, "actorIds", []),
        "intervals": getattr(exc, "intervals", []),
    })


@app.exception_handler(InputError)
async def invalid_input(request: Request, exc: InputError):
    return error(exc, getattr(request.state, "revision", None), getattr(exc, "status", 422))


async def read_body(request):
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_BODY:
            exc = InputError("The request exceeds the 8 MiB limit.")
            exc.status = 413
            raise exc
        body.extend(chunk)
    data = await run_in_threadpool(read_json, body)
    if not isinstance(data, dict):
        raise InputError("The request body must be a JSON object.")
    return data


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/import")
async def parse(request: Request):
    data = await read_body(request)
    return await run_in_threadpool(import_project, data.get("content"))


def compute(project):
    from .solver import layout

    return layout(project["story"], project["edits"], project["settings"])


@app.post("/layout")
async def solve(request: Request):
    data = await read_body(request)
    revision = data.get("revision", 0)
    if type(revision) is not int or not 0 <= revision < 2**53:
        raise InputError("The revision must be a nonnegative safe integer.")
    request.state.revision = revision
    project = await run_in_threadpool(validate_project, data)
    try:
        result = await asyncio.get_running_loop().run_in_executor(
            getattr(app.state, "pool", None), compute, project
        )
    except ValueError as exc:
        return error(exc, revision, 409)
    return {**result, "revision": revision}


@app.get("/fog-harbor.json")
def json_example():
    return FileResponse(ROOT / "fog-harbor.json", media_type="application/json")


@app.get("/examples/fog-harbor.xml")
def xml_example():
    return FileResponse(ROOT / "examples/fog-harbor.xml", media_type="application/xml")


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="editor")
