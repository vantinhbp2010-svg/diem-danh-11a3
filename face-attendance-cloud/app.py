import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from typing import Any

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from insightface.app import FaceAnalysis
from supabase import Client, create_client

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("face-attendance")

SIMILARITY_THRESHOLD = float(os.getenv("FACE_SIMILARITY_THRESHOLD", "0.45"))
FACE_CACHE_TTL_SECONDS = int(os.getenv("FACE_CACHE_TTL_SECONDS", "60"))
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 12_000_000
FACE_VECTOR_SIZE = 512
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}

if not 0 <= SIMILARITY_THRESHOLD <= 1:
    raise RuntimeError("FACE_SIMILARITY_THRESHOLD must be between 0 and 1.")

supabase_client: Client | None = None
face_app: FaceAnalysis | None = None
security = HTTPBearer(auto_error=False)
_model_lock = threading.Lock()
_cache_lock = threading.Lock()
_face_cache: dict[str, Any] | None = None
_face_cache_loaded_at = 0.0


@asynccontextmanager
async def lifespan(_: FastAPI):
    global supabase_client, face_app

    supabase_url = os.getenv("SUPABASE_URL", "").strip()
    service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_role_key:
        raise RuntimeError(
            "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the backend environment."
        )

    supabase_client = create_client(supabase_url, service_role_key)
    face_app = FaceAnalysis(
        name="buffalo_s",
        providers=["CPUExecutionProvider"],
    )
    face_app.prepare(ctx_id=-1, det_size=(320, 320))
    logger.info("InsightFace buffalo_s ready on CPU.")
    yield
    face_app = None
    supabase_client = None


app = FastAPI(
    title="Face Attendance API",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def _client() -> Client:
    if supabase_client is None:
        raise HTTPException(status_code=503, detail="Database chưa sẵn sàng.")
    return supabase_client


def _user_id(user: Any) -> str:
    value = getattr(user, "id", None)
    if not value:
        raise HTTPException(status_code=401, detail="Token Supabase không hợp lệ.")
    return str(value)


def require_staff(
    token: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict[str, str]:
    if token is None or token.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập.")

    try:
        response = _client().auth.get_user(token.credentials)
        user = response.user
    except Exception as error:
        logger.info("Supabase rejected an access token: %s", type(error).__name__)
        raise HTTPException(status_code=401, detail="Phiên đăng nhập không hợp lệ.") from error

    user_id = _user_id(user)
    try:
        response = (
            _client()
            .table("attendance_staff")
            .select("role")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
    except Exception as error:
        logger.exception("Could not check the staff allowlist.")
        raise HTTPException(status_code=503, detail="Không thể kiểm tra quyền truy cập.") from error

    staff_record = response.data
    if not staff_record or staff_record.get("role") not in {"admin", "staff"}:
        raise HTTPException(status_code=403, detail="Tài khoản chưa được cấp quyền nhân viên.")
    return {"user_id": user_id, "role": staff_record["role"]}


def require_admin(actor: dict[str, str] = Depends(require_staff)) -> dict[str, str]:
    if actor["role"] != "admin":
        raise HTTPException(status_code=403, detail="Chỉ Admin mới được đăng ký khuôn mặt.")
    return actor


def _decode_image(image_bytes: bytes) -> np.ndarray:
    if not image_bytes or len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh rỗng hoặc vượt quá 8 MB.")

    image = cv2.imdecode(np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(status_code=400, detail="Không đọc được ảnh gửi lên.")
    height, width = image.shape[:2]
    if height * width > MAX_IMAGE_PIXELS:
        raise HTTPException(status_code=413, detail="Kích thước ảnh vượt quá giới hạn.")
    return image


async def _read_image(image: UploadFile) -> np.ndarray:
    if image.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail="Chỉ chấp nhận JPEG, PNG hoặc WebP.")
    image_bytes = await image.read(MAX_UPLOAD_BYTES + 1)
    return _decode_image(image_bytes)


def _extract_faces(image: np.ndarray) -> list[Any]:
    if face_app is None:
        raise HTTPException(status_code=503, detail="Model nhận diện chưa sẵn sàng.")
    try:
        with _model_lock:
            return face_app.get(image)
    except Exception as error:
        logger.exception("InsightFace inference failed.")
        raise HTTPException(status_code=503, detail="Model không xử lý được ảnh.") from error


def _vector_from_row(raw_vector: Any) -> np.ndarray | None:
    try:
        if isinstance(raw_vector, str):
            raw_vector = np.fromstring(raw_vector.strip("[]"), sep=",", dtype=np.float32)
        vector = np.asarray(raw_vector, dtype=np.float32)
        if vector.shape != (FACE_VECTOR_SIZE,) or not np.isfinite(vector).all():
            return None
        norm = float(np.linalg.norm(vector))
        if norm <= 0:
            return None
        return vector / norm
    except (TypeError, ValueError):
        return None


def _load_face_cache() -> dict[str, Any]:
    try:
        response = (
            _client()
            .table("face_embeddings")
            .select("user_id,name,embedding")
            .execute()
        )
    except Exception as error:
        logger.exception("Could not read face embeddings from Supabase.")
        raise HTTPException(status_code=503, detail="Không thể tải dữ liệu khuôn mặt.") from error

    records: list[dict[str, Any]] = []
    for row in response.data or []:
        vector = _vector_from_row(row.get("embedding"))
        if vector is None:
            logger.warning("Skipping malformed embedding for user %s.", row.get("user_id"))
            continue
        records.append({
            "user_id": str(row["user_id"]),
            "name": str(row.get("name") or row["user_id"]),
            "embedding": vector,
        })

    matrix = (
        np.stack([record["embedding"] for record in records]).astype(np.float32)
        if records
        else np.empty((0, FACE_VECTOR_SIZE), dtype=np.float32)
    )
    return {"records": records, "matrix": matrix}


def _get_face_cache() -> dict[str, Any]:
    global _face_cache, _face_cache_loaded_at
    with _cache_lock:
        if (
            _face_cache is not None
            and time.monotonic() - _face_cache_loaded_at < FACE_CACHE_TTL_SECONDS
        ):
            return _face_cache

        updated_cache = _load_face_cache()
        _face_cache = updated_cache
        _face_cache_loaded_at = time.monotonic()
        return updated_cache


def _upsert_face(user_id: str, name: str, embedding: np.ndarray) -> None:
    global _face_cache, _face_cache_loaded_at
    try:
        _client().table("face_embeddings").upsert({
            "user_id": user_id,
            "name": name,
            "embedding": "[" + ",".join(f"{float(value):.8f}" for value in embedding) + "]",
        }).execute()
    except Exception as error:
        logger.exception("Could not save an embedding to Supabase.")
        raise HTTPException(status_code=503, detail="Không thể lưu khuôn mặt vào Supabase.") from error
    with _cache_lock:
        _face_cache = None
        _face_cache_loaded_at = 0.0


def _record_attendance(
    user_id: str,
    name: str,
    confidence: float,
    bbox: list[float],
) -> bool:
    try:
        response = _client().rpc(
            "record_attendance_once",
            {
                "p_user_id": user_id,
                "p_name": name,
                "p_confidence": confidence,
                "p_bbox": bbox,
            },
        ).execute()
    except Exception as error:
        logger.exception("Could not record attendance.")
        raise HTTPException(status_code=503, detail="Không thể ghi nhận điểm danh.") from error

    result = response.data
    if isinstance(result, list):
        result = result[0] if result else False
    if isinstance(result, dict):
        result = next(iter(result.values()), False)
    return result is True


@app.get("/")
def health_check() -> dict[str, Any]:
    return {
        "status": "ok" if face_app is not None and supabase_client is not None else "starting",
        "model": "buffalo_s",
        "provider": "CPUExecutionProvider",
    }


@app.post("/register")
async def register_face(
    user_id: str = Form(..., min_length=1, max_length=128),
    name: str = Form(..., min_length=1, max_length=200),
    image: UploadFile = File(...),
    _: dict[str, str] = Depends(require_admin),
) -> dict[str, Any]:
    normalized_user_id = user_id.strip()
    normalized_name = name.strip()
    if not normalized_user_id or not normalized_name:
        raise HTTPException(status_code=422, detail="Mã người dùng và tên không được để trống.")

    image_data = await _read_image(image)
    faces = await run_in_threadpool(_extract_faces, image_data)
    if len(faces) != 1:
        raise HTTPException(
            status_code=422,
            detail=f"Ảnh đăng ký phải có đúng một khuôn mặt; tìm thấy {len(faces)}.",
        )

    embedding = _vector_from_row(faces[0].normed_embedding)
    if embedding is None:
        raise HTTPException(status_code=422, detail="Không trích xuất được vector khuôn mặt hợp lệ.")

    await run_in_threadpool(_upsert_face, normalized_user_id, normalized_name, embedding)
    return {"ok": True, "user_id": normalized_user_id, "name": normalized_name}


@app.post("/recognize")
async def recognize_faces(
    image: UploadFile = File(...),
    _: dict[str, str] = Depends(require_staff),
) -> dict[str, Any]:
    image_data = await _read_image(image)
    detected_faces = await run_in_threadpool(_extract_faces, image_data)
    cache = await run_in_threadpool(_get_face_cache)
    candidates: dict[str, dict[str, Any]] = {}

    if cache["records"]:
        for detected_face in detected_faces:
            query_vector = _vector_from_row(detected_face.normed_embedding)
            if query_vector is None:
                continue
            similarities = cache["matrix"] @ query_vector
            best_index = int(np.argmax(similarities))
            confidence = float(similarities[best_index])
            if confidence < SIMILARITY_THRESHOLD:
                continue

            record = cache["records"][best_index]
            bbox = [float(value) for value in detected_face.bbox.tolist()]
            candidate = {
                "matched": True,
                "user_id": record["user_id"],
                "name": record["name"],
                "confidence": confidence,
                "bbox": bbox,
            }
            previous = candidates.get(record["user_id"])
            if previous is None or confidence > previous["confidence"]:
                candidates[record["user_id"]] = candidate

    matches = []
    for candidate in candidates.values():
        attendance_recorded = await run_in_threadpool(
            _record_attendance,
            candidate["user_id"],
            candidate["name"],
            candidate["confidence"],
            candidate["bbox"],
        )
        matches.append({**candidate, "attendance_recorded": attendance_recorded})

    first_match = matches[0] if matches else {
        "matched": False,
        "user_id": None,
        "name": None,
        "confidence": 0.0,
        "bbox": None,
        "attendance_recorded": False,
    }
    return {**first_match, "results": matches}


@app.get("/history")
def attendance_history(
    _: dict[str, str] = Depends(require_staff),
) -> dict[str, Any]:
    try:
        response = (
            _client()
            .table("attendance_events")
            .select("id,user_id,name,confidence,bbox,created_at")
            .order("created_at", desc=True)
            .limit(100)
            .execute()
        )
    except Exception as error:
        logger.exception("Could not read attendance history.")
        raise HTTPException(status_code=503, detail="Không thể tải lịch sử điểm danh.") from error
    return {"items": response.data or []}
