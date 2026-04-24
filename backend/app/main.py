from pathlib import Path
import asyncio
import time
from urllib.parse import urlencode

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Any


LIBRARY_API_URL = "https://libst.sdufe.edu.cn/api.php/v3qrtime"
LIBRARY_REFERER = "https://libst.sdufe.edu.cn/"
CHROME_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36"
)
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
CACHE_TTL_SECONDS = 10.0


cache_lock = asyncio.Lock()
qr_data_cache = {
    "value": None,
    "expires_at": 0.0,
}


class QRDataResponse(BaseModel):
    data: str
    target_url: str


def normalize_token(value: Any) -> str:
    if isinstance(value, str):
        return value.strip()

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(value)

    return ""


def build_target_url(token: str) -> str:
    query_string = urlencode({"school": "sdufe", "type": "1", "t": token})
    return f"http://www.skalibrary.net/wx/scancheck?{query_string}"


def get_cached_qr_data() -> QRDataResponse | None:
    cached_value = qr_data_cache["value"]
    if cached_value is None:
        return None

    if time.monotonic() >= qr_data_cache["expires_at"]:
        return None

    return cached_value


async def fetch_latest_qr_data() -> QRDataResponse:
    headers = {
        "Referer": LIBRARY_REFERER,
        "User-Agent": CHROME_USER_AGENT,
    }

    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            response = await client.get(LIBRARY_API_URL, headers=headers)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Upstream request failed: {exc}") from exc

    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Upstream response was not valid JSON") from exc

    token = normalize_token(payload.get("data"))
    if not token:
        raise HTTPException(status_code=502, detail="Upstream JSON did not include a usable data field")

    qr_data = QRDataResponse(data=token, target_url=build_target_url(token))
    qr_data_cache["value"] = qr_data
    qr_data_cache["expires_at"] = time.monotonic() + CACHE_TTL_SECONDS
    return qr_data


app = FastAPI(title="SDUFE Library Sign QR")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/api/qr-data", response_model=QRDataResponse)
async def get_qr_data() -> QRDataResponse:
    cached_qr_data = get_cached_qr_data()
    if cached_qr_data is not None:
        return cached_qr_data

    async with cache_lock:
        cached_qr_data = get_cached_qr_data()
        if cached_qr_data is not None:
            return cached_qr_data

        return await fetch_latest_qr_data()


app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
