import base64
import binascii
import logging
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import cv2
import firebase_admin
import numpy as np
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth, credentials, firestore
from insightface.app import FaceAnalysis
from pydantic import BaseModel, Field

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("attendance-face-api")

PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "diem-danh-11a3")
SIMILARITY_THRESHOLD = float(os.getenv("FACE_SIMILARITY_THRESHOLD", "0.4"))
FACE_CACHE_TTL_SECONDS = int(os.getenv("FACE_CACHE_TTL_SECONDS", "300"))
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 12_000_000
FACE_DIMENSIONS = 512

origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app = FastAPI(title="School Attendance Face Recognition API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

security = HTTPBearer(auto_error=False)

# CPU is the default. Set INSIGHTFACE_CTX_ID=0 only when CUDA is installed/configured.
face_app = FaceAnalysis(name="buffalo_s")
face_app.prepare(
    ctx_id=int(os.getenv("INSIGHTFACE_CTX_ID", "-1")),
    det_size=(640, 640),
)

_firebase_lock = threading.Lock()
_firebase_db = None
_cache_lock = threading.Lock()
_embedding_cache: dict[str, Any] | None = None
_embedding_cache_loaded_at = 0.0
_inference_lock = threading.Lock()


def get_firestore_client():
    global _firebase_db
    if _firebase_db is not None:
        return _firebase_db

    with _firebase_lock:
        if _firebase_db is not None:
            return _firebase_db

        try:
            firebase_app = firebase_admin.get_app()
        except ValueError:
            credential_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
            if credential_path:
                firebase_app = firebase_admin.initialize_app(
                    credentials.Certificate(credential_path),
                    options={"projectId": PROJECT_ID},
                )
            else:
                firebase_app = firebase_admin.initialize_app(
                    options={"projectId": PROJECT_ID}
                )

        _firebase_db = firestore.client(firebase_app)
        return _firebase_db


def require_admin(
    token: HTTPAuthorizationCredentials | None = Depends(security),
):
    if token is None or token.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Cần đăng nhập bằng tài khoản Admin.")

    try:
        get_firestore_client()
    except Exception as error:
        logger.exception("Firebase Admin credentials are not configured.")
        raise HTTPException(
            status_code=503,
            detail="Backend chưa được cấu hình thông tin xác thực Firebase Admin.",
        ) from error

    try:
        claims = auth.verify_id_token(token.credentials, check_revoked=True)
    except Exception as error:
        logger.info("Từ chối Firebase token: %s", getattr(error, "code", type(error).__name__))
        raise HTTPException(status_code=401, detail="Phiên đăng nhập không hợp lệ.") from error

    if claims.get("admin") is not True and claims.get("isAdmin") is not True:
        raise HTTPException(status_code=403, detail="Chỉ Admin mới được sử dụng nhận diện.")

    return claims


class RecognitionRequest(BaseModel):
    image_base64: str = Field(min_length=1, max_length=12_000_000)


def _student_name(student: dict[str, Any] | None, student_id: str) -> str:
    if not student:
        return student_id
    return str(
        student.get("name")
        or student.get("hoTen")
        or student.get("tenHS")
        or student.get("ten")
        or student_id
    )


def _load_class_embeddings(class_id: str) -> list[dict[str, Any]]:
    db = get_firestore_client()
    class_ref = db.collection("lop").document(class_id)
    class_snapshot = class_ref.get()
    class_data = class_snapshot.to_dict() or {}
    roster = class_data.get("students") or []
    student_names = {
        str(student.get("id")): _student_name(student, str(student.get("id")))
        for student in roster
        if isinstance(student, dict) and student.get("id") is not None
    }

    records = []
    for face_snapshot in class_ref.collection("faces_insight").stream():
        face_data = face_snapshot.to_dict() or {}
        student_id = str(face_data.get("maHS") or face_snapshot.id)
        raw_embedding = face_data.get("embedding")
        if not isinstance(raw_embedding, list):
            logger.warning("Bỏ qua vector khuôn mặt không hợp lệ: lớp=%s, mãHS=%s", class_id, student_id)
            continue

        embedding = np.asarray(raw_embedding, dtype=np.float32)
        if embedding.shape != (FACE_DIMENSIONS,) or not np.isfinite(embedding).all():
            logger.warning("Bỏ qua vector sai kích thước/giá trị: lớp=%s, mãHS=%s", class_id, student_id)
            continue

        norm = float(np.linalg.norm(embedding))
        if norm <= 0:
            logger.warning("Bỏ qua vector rỗng: lớp=%s, mãHS=%s", class_id, student_id)
            continue

        records.append(
            {
                "maHS": student_id,
                "maLop": class_id,
                "tenHS": str(face_data.get("tenHS") or student_names.get(student_id, student_id)),
                "embedding": embedding / norm,
            }
        )
    return records


def _load_embedding_cache() -> dict[str, Any]:
    db = get_firestore_client()
    class_list_snapshot = db.collection("lop").document("danhSachLop").get()
    class_ids = list((class_list_snapshot.to_dict() or {}).get("data", {}).keys())
    if not class_ids:
        return {
            "embeddings": np.empty((0, FACE_DIMENSIONS), dtype=np.float32),
            "records": [],
        }

    records: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=min(12, len(class_ids))) as executor:
        futures = [executor.submit(_load_class_embeddings, class_id) for class_id in class_ids]
        for future in futures:
            records.extend(future.result())

    if records:
        matrix = np.stack([record["embedding"] for record in records]).astype(np.float32)
    else:
        matrix = np.empty((0, FACE_DIMENSIONS), dtype=np.float32)

    logger.info("Đã nạp %d vector khuôn mặt từ %d lớp.", len(records), len(class_ids))
    return {"embeddings": matrix, "records": records}


def get_embedding_cache() -> dict[str, Any]:
    global _embedding_cache, _embedding_cache_loaded_at
    with _cache_lock:
        cache_is_fresh = (
            _embedding_cache is not None
            and time.monotonic() - _embedding_cache_loaded_at < FACE_CACHE_TTL_SECONDS
        )
        if cache_is_fresh:
            return _embedding_cache

        try:
            refreshed_cache = _load_embedding_cache()
        except Exception as error:
            logger.exception("Không thể tải vector khuôn mặt từ Firestore.")
            if _embedding_cache is not None:
                # Do not silently use stale face data after a failed refresh.
                raise HTTPException(
                    status_code=503,
                    detail="Không thể làm mới dữ liệu khuôn mặt từ Firestore.",
                ) from error
            raise HTTPException(
                status_code=503,
                detail="Không thể tải dữ liệu khuôn mặt từ Firestore.",
            ) from error

        _embedding_cache = refreshed_cache
        _embedding_cache_loaded_at = time.monotonic()
        return _embedding_cache


def _decode_image(image_base64: str) -> np.ndarray:
    encoded = image_base64.split(",", 1)[1] if image_base64.startswith("data:") else image_base64
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(status_code=400, detail="Ảnh gửi lên không phải base64 hợp lệ.") from error

    if not image_bytes or len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh vượt quá giới hạn dung lượng cho phép.")

    image = cv2.imdecode(np.frombuffer(image_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(status_code=400, detail="Không thể giải mã ảnh gửi lên.")

    height, width = image.shape[:2]
    if height * width > MAX_IMAGE_PIXELS:
        raise HTTPException(status_code=413, detail="Kích thước ảnh vượt quá giới hạn cho phép.")
    return image


@app.post("/api/nhan-dien")
def recognize_faces(
    request: RecognitionRequest,
    _admin: dict[str, Any] = Depends(require_admin),
):
    image = _decode_image(request.image_base64)
    cache = get_embedding_cache()
    if not cache["records"]:
        return []

    try:
        # Serialize model inference to avoid unsafe concurrent access to ONNX sessions.
        with _inference_lock:
            faces = face_app.get(image)
    except Exception as error:
        logger.exception("InsightFace inference failed.")
        raise HTTPException(status_code=503, detail="Không thể xử lý ảnh bằng InsightFace.") from error

    results_by_student: dict[tuple[str, str], dict[str, Any]] = {}
    for face in faces:
        embedding = np.asarray(face.normed_embedding, dtype=np.float32)
        if embedding.shape != (FACE_DIMENSIONS,) or not np.isfinite(embedding).all():
            continue

        norm = float(np.linalg.norm(embedding))
        if norm <= 0:
            continue
        similarities = cache["embeddings"] @ (embedding / norm)
        best_index = int(np.argmax(similarities))
        similarity = float(similarities[best_index])
        if similarity <= SIMILARITY_THRESHOLD:
            continue

        record = cache["records"][best_index]
        key = (record["maLop"], record["maHS"])
        existing = results_by_student.get(key)
        if existing is None or similarity > existing["doTinCay"]:
            results_by_student[key] = {
                "maHS": record["maHS"],
                "maLop": record["maLop"],
                "tenHS": record["tenHS"],
                "doTinCay": similarity,
            }

    return list(results_by_student.values())
