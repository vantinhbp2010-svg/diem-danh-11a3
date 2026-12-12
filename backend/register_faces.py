import argparse
import logging
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from firebase_admin import firestore

from main import face_app, get_firestore_client

logger = logging.getLogger("register-insightface")


def _student_names_for_class(db, class_id: str) -> dict[str, str]:
    snapshot = db.collection("lop").document(class_id).get()
    students = (snapshot.to_dict() or {}).get("students") or []
    return {
        str(student["id"]): str(
            student.get("name")
            or student.get("hoTen")
            or student.get("tenHS")
            or student.get("ten")
            or student["id"]
        )
        for student in students
        if isinstance(student, dict) and student.get("id") is not None
    }


def _embedding_for_image(image_path: Path) -> list[float]:
    image = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Không đọc được ảnh.")

    faces = face_app.get(image)
    if len(faces) != 1:
        raise ValueError(f"Ảnh cần đúng 1 khuôn mặt; tìm thấy {len(faces)}.")

    embedding = np.asarray(faces[0].normed_embedding, dtype=np.float32)
    if embedding.shape != (512,) or not np.isfinite(embedding).all():
        raise ValueError("InsightFace trả về vector không hợp lệ.")
    return embedding.tolist()


def register_faces(root: Path) -> tuple[int, int]:
    db = get_firestore_client()
    registered = 0
    failed = 0

    if not root.is_dir():
        raise FileNotFoundError(f"Không tìm thấy thư mục ảnh: {root}")

    for class_dir in sorted(path for path in root.iterdir() if path.is_dir()):
        class_id = class_dir.name
        student_names = _student_names_for_class(db, class_id)
        for image_path in sorted(class_dir.glob("*.jpg")):
            student_id = image_path.stem
            try:
                embedding = _embedding_for_image(image_path)
                ten_hs = student_names.get(student_id, student_id)
                (
                    db.collection("lop")
                    .document(class_id)
                    .collection("faces_insight")
                    .document(student_id)
                    .set(
                        {
                            "maHS": student_id,
                            "maLop": class_id,
                            "tenHS": ten_hs,
                            "embedding": embedding,
                            "model": "buffalo_s",
                            "updatedAt": firestore.SERVER_TIMESTAMP,
                        }
                    )
                )
                registered += 1
                print(f"Đã đăng ký: {class_id}/{student_id}")
            except Exception as error:
                failed += 1
                logger.error("Lỗi %s/%s: %s", class_id, student_id, error)

    return registered, failed


def main():
    parser = argparse.ArgumentParser(
        description="Trích xuất và lưu embedding InsightFace từ data/faces."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "faces",
        help="Thư mục gốc chứa ảnh theo cấu trúc [maLop]/[maHS].jpg.",
    )
    args = parser.parse_args()

    registered, failed = register_faces(args.root)
    print(f"Hoàn tất: {registered} ảnh thành công, {failed} ảnh lỗi.")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
