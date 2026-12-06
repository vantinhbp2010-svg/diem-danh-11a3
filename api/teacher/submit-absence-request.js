import { FieldPath } from "firebase-admin/firestore";
import {
  getAdminFirestoreInstance,
  requireStaff,
} from "../_lib/firebaseAdmin.js";
import { DIEM_TRU_VANG_KHONG_PHEP } from "../../src/diemThiDua.js";

function isValidDate(date) {
  if (typeof date !== "string") return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

function buildAttendancePatch(date, studentId, buoi, records) {
  const data = {};
  for (const [tiet, record] of records) {
    let node = data;
    for (const segment of [date, studentId, buoi]) {
      if (!Object.hasOwn(node, segment)) {
        Object.defineProperty(node, segment, {
          value: {},
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      node = node[segment];
    }
    Object.defineProperty(node, `tiet${tiet}`, {
      value: record,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return { data };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authorization = await requireStaff(req, res);
  if (!authorization) return;
  if (authorization.isAdmin || authorization.decodedToken.teacher !== true) {
    return res.status(403).json({ error: "Chỉ Giáo viên mới được gửi đơn xin nghỉ." });
  }

  const {
    studentId,
    maLop,
    date,
    buoi,
    tietBatDau,
    tietKetThuc,
    lyDo,
    minhChung,
  } = req.body || {};
  const periods = buoi === "sang" ? [1, 2, 3, 4, 5] : [2, 3, 4, 5];
  if (
    typeof studentId !== "string" ||
    !studentId.trim() ||
    studentId.includes("/") ||
    studentId.length > 128 ||
    !isValidDate(date) ||
    !["sang", "chieu"].includes(buoi) ||
    !Number.isInteger(tietBatDau) ||
    !Number.isInteger(tietKetThuc) ||
    !periods.includes(tietBatDau) ||
    !periods.includes(tietKetThuc) ||
    tietBatDau > tietKetThuc ||
    typeof lyDo !== "string" ||
    !lyDo.trim() ||
    lyDo.trim().length > 1000 ||
    typeof minhChung !== "string" ||
    !minhChung.trim()
  ) {
    return res.status(400).json({ error: "Thông tin đơn xin nghỉ không hợp lệ." });
  }

  let proofUrl;
  try {
    proofUrl = new URL(minhChung.trim());
  } catch {
    return res.status(400).json({ error: "Ảnh minh chứng không hợp lệ." });
  }
  if (proofUrl.protocol !== "https:") {
    return res.status(400).json({ error: "Ảnh minh chứng phải dùng đường dẫn HTTPS." });
  }

  const normalizedStudentId = studentId.trim();
  const month = date.slice(0, 7);
  try {
    const firestore = getAdminFirestoreInstance();
    const requestRef = firestore.collection("donXinNghi").doc();
    const attendanceRef = firestore
      .collection("diemdanh")
      .doc(`diemdanh_thang_${month}`);

    const requestId = await firestore.runTransaction(async (transaction) => {
      const attendanceSnapshot = await transaction.get(attendanceRef);
      const monthData = attendanceSnapshot.exists
        ? attendanceSnapshot.data()?.data || {}
        : {};
      const sessionRecords =
        monthData?.[date]?.[normalizedStudentId]?.[buoi] || {};
      const attendanceRecords = [];

      for (let tiet = tietBatDau; tiet <= tietKetThuc; tiet++) {
        const current = sessionRecords[`tiet${tiet}`];
        if (
          current?.donXinNghiStatus === "ChoDuyet" ||
          (current &&
            !["Vắng", "ChoDuyet", "Chờ duyệt"].includes(current.trangThai))
        ) {
          throw new Error("ATTENDANCE_NOT_ABSENT");
        }
        attendanceRecords.push([
          tiet,
          {
            ...current,
            trangThai: "Vắng",
            gioVao: null,
            phutTre: 0,
            diemTru: -DIEM_TRU_VANG_KHONG_PHEP,
            adminDuyet: false,
            donXinNghiId: requestRef.id,
            donXinNghiStatus: "ChoDuyet",
          },
        ]);
      }

      transaction.create(requestRef, {
        studentId: normalizedStudentId,
        maLop: typeof maLop === "string" ? maLop.slice(0, 80) : "",
        date,
        buoi,
        tietBatDau,
        tietKetThuc,
        lyDo: lyDo.trim(),
        minhChung: minhChung.trim(),
        trangThai: "ChoDuyet",
        createdAt: Date.now(),
        createdBy: authorization.decodedToken.uid,
      });

      if (attendanceSnapshot.exists) {
        const updates = attendanceRecords.flatMap(([tiet, record]) => [
          new FieldPath("data", date, normalizedStudentId, buoi, `tiet${tiet}`),
          record,
        ]);
        transaction.update(attendanceRef, ...updates);
      } else {
        transaction.set(
          attendanceRef,
          buildAttendancePatch(date, normalizedStudentId, buoi, attendanceRecords)
        );
      }
      return requestRef.id;
    });

    return res.status(201).json({ ok: true, requestId, date });
  } catch (error) {
    if (error.message === "ATTENDANCE_NOT_ABSENT") {
      return res.status(409).json({
        error: "Không thể gửi đơn cho tiết đã được ghi nhận điểm danh hoặc đang chờ duyệt.",
      });
    }
    console.error("Không thể tạo đơn xin nghỉ:", error.code || error.message);
    return res.status(500).json({ error: "Không thể lưu đơn xin nghỉ." });
  }
}
