"""FastAPI application entrypoint for TableStack Mini CRM."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db import ensure_working_db
from app.routes.crm import router as crm_router
from app.routes.eda import router as eda_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_working_db(force_reset=False)
    yield


app = FastAPI(
    title="TableStack Mini CRM & Self-Serve EDA API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(crm_router)
app.include_router(eda_router)
