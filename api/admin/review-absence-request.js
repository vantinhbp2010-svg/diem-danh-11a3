import { FieldPath } from "firebase-admin/firestore";
import {
  getAdminFirestoreInstance,
  requireAdmin,
} from "../_lib/firebaseAdmin.js";

function getRequestPeriods(request) {
  const periods = request.buoi === "sang" ? [1, 2, 3, 4, 5] : [2, 3, 4, 5];
  if (
    !periods.includes(request.tietBatDau) ||
    !periods.includes(request.tietKetThuc) ||
    request.tietBatDau > request.tietKetThuc
  ) {
    return null;
  }
  return Array.from(
    { length: request.tietKetThuc - request.tietBatDau + 1 },
    (_, index) => request.tietBatDau + index
  );
}

function isValidDate(date) {
  if (typeof date !== "string") return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authorization = await requireAdmin(req, res);
  if (!authorization) return;

  const { requestId, quyetDinh } = req.body || {};
  if (
    typeof requestId !== "string" ||
    !requestId.trim() ||
    requestId.includes("/") ||
    !["duyet", "tuChoi"].includes(quyetDinh)
  ) {
    return res.status(400).json({ error: "Yêu cầu duyệt đơn không hợp lệ." });
  }

  try {
    const firestore = getAdminFirestoreInstance();
    const requestRef = firestore.collection("donXinNghi").doc(requestId.trim());
    const result = await firestore.runTransaction(async (transaction) => {
      const requestSnapshot = await transaction.get(requestRef);
      const request = requestSnapshot.exists ? requestSnapshot.data() : null;
      if (!request || request.trangThai !== "ChoDuyet") {
        throw new Error("REQUEST_NOT_PENDING");
      }

      const periods = getRequestPeriods(request);
      if (
        !periods ||
        typeof request.studentId !== "string" ||
        !request.studentId ||
        request.studentId.includes("/") ||
        !isValidDate(request.date) ||
        !["sang", "chieu"].includes(request.buoi)
      ) {
        throw new Error("REQUEST_INVALID");
      }

      const attendanceRef = firestore
        .collection("diemdanh")
        .doc(`diemdanh_thang_${request.date.slice(0, 7)}`);
      const attendanceSnapshot = await transaction.get(attendanceRef);
      const monthData = attendanceSnapshot.exists
        ? attendanceSnapshot.data()?.data || {}
        : {};
      const records = periods.map((tiet) => ({
        tiet,
        current: monthData?.[request.date]?.[request.studentId]?.[
          request.buoi
        ]?.[`tiet${tiet}`],
      }));

      if (quyetDinh === "duyet") {
        if (
          !attendanceSnapshot.exists ||
          records.some(
            ({ current }) =>
              current?.donXinNghiId !== requestId ||
              current.donXinNghiStatus !== "ChoDuyet"
          )
        ) {
          throw new Error("ATTENDANCE_NOT_PENDING");
        }

        if (typeof request.minhChung !== "string") {
          throw new Error("REQUEST_PROOF_INVALID");
        }
        let proofUrl;
        try {
          proofUrl = new URL(request.minhChung);
        } catch {
          throw new Error("REQUEST_PROOF_INVALID");
        }
        if (proofUrl.protocol !== "https:") {
          throw new Error("REQUEST_PROOF_INVALID");
        }
        const updates = records.flatMap(({ tiet, current }) => [
          new FieldPath(
            "data",
            request.date,
            request.studentId,
            request.buoi,
            `tiet${tiet}`
          ),
          {
            ...current,
            trangThai: "Có phép",
            minhChung: request.minhChung,
            adminDuyet: true,
            diemTru: 0,
            donXinNghiStatus: "AdminDaDuyet",
          },
        ]);
        transaction.update(attendanceRef, ...updates);
      } else if (attendanceSnapshot.exists) {
        const updates = records
          .filter(({ current }) => current?.donXinNghiId === requestId)
          .flatMap(({ tiet, current }) => [
            new FieldPath(
              "data",
              request.date,
              request.studentId,
              request.buoi,
              `tiet${tiet}`
            ),
            { ...current, donXinNghiStatus: "TuChoi" },
          ]);
        if (updates.length > 0) transaction.update(attendanceRef, ...updates);
      }

      const trangThai = quyetDinh === "duyet" ? "AdminDaDuyet" : "TuChoi";
      transaction.update(requestRef, {
        trangThai,
        reviewedAt: Date.now(),
        reviewedBy: authorization.decodedToken.uid,
      });
      return { trangThai, date: request.date };
    });

    return res.status(200).json({ ok: true, ...result });
  } catch (error) {
    if (error.message === "REQUEST_NOT_PENDING") {
      return res.status(409).json({ error: "Đơn không còn ở trạng thái chờ duyệt." });
    }
    if (error.message === "ATTENDANCE_NOT_PENDING") {
      return res.status(409).json({ error: "Các tiết điểm danh không còn khớp với đơn này." });
    }
    if (error.message === "REQUEST_INVALID" || error.message === "REQUEST_PROOF_INVALID") {
      return res.status(400).json({ error: "Dữ liệu đơn hoặc ảnh minh chứng không hợp lệ." });
    }
    console.error("Không thể xử lý đơn xin nghỉ:", error.code || error.message);
    return res.status(500).json({ error: "Không thể cập nhật đơn xin nghỉ." });
  }
}
