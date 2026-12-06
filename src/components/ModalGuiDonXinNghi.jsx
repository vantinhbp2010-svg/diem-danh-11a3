import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import ModalPortal from "../ModalPortal";
import AttendanceProofField from "./AttendanceProofField";

export default function ModalGuiDonXinNghi({
  students,
  maLop,
  initialStudentId,
  initialDate,
  initialBuoi,
  initialTiet,
  onClose,
  onSubmit,
}) {
  const [studentId, setStudentId] = useState(initialStudentId || "");
  const [date, setDate] = useState(initialDate);
  const [buoi, setBuoi] = useState(initialBuoi);
  const [tietBatDau, setTietBatDau] = useState(initialTiet);
  const [tietKetThuc, setTietKetThuc] = useState(initialTiet);
  const [lyDo, setLyDo] = useState("");
  const [minhChung, setMinhChung] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const periods = useMemo(
    () => (buoi === "sang" ? [1, 2, 3, 4, 5] : [2, 3, 4, 5]),
    [buoi]
  );
  const endPeriods = periods.filter((period) => period >= tietBatDau);

  async function guiDon(event) {
    event.preventDefault();
    setError("");

    if (!studentId || !date || !lyDo.trim() || !minhChung) {
      setError("Vui lòng nhập đủ thông tin, lý do và ảnh minh chứng.");
      return;
    }
    if (
      !periods.includes(tietBatDau) ||
      !periods.includes(tietKetThuc) ||
      tietBatDau > tietKetThuc
    ) {
      setError("Khoảng tiết không hợp lệ.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        studentId,
        maLop,
        date,
        buoi,
        tietBatDau,
        tietKetThuc,
        lyDo: lyDo.trim(),
        minhChung,
      });
      onClose();
    } catch (submitError) {
      setError(submitError.message || "Không thể gửi đơn xin nghỉ.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalPortal>
      <motion.div
        className="modal-sua"
        role="presentation"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.form
          className="modal-sua-box"
          onSubmit={guiDon}
          onClick={(event) => event.stopPropagation()}
          initial={{ scale: 0.94, opacity: 0, y: 16 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.94, opacity: 0, y: 16 }}
        >
          <h3>📝 Gửi đơn xin nghỉ phép</h3>
          <p>Đơn sẽ được Admin xem xét. Trong thời gian chờ, tiết nghỉ vẫn tính vắng.</p>

          <div className="sua-group">
            <label htmlFor="leave-student">Học sinh:</label>
            <select
              id="leave-student"
              value={studentId}
              onChange={(event) => setStudentId(event.target.value)}
              required
            >
              <option value="">-- Chọn học sinh --</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name} ({student.id})
                </option>
              ))}
            </select>
          </div>

          <div className="sua-group">
            <label htmlFor="leave-date">Ngày nghỉ:</label>
            <input
              id="leave-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </div>

          <div className="sua-group">
            <label htmlFor="leave-session">Buổi:</label>
            <select
              id="leave-session"
              value={buoi}
              onChange={(event) => {
                const nextSession = event.target.value;
                const firstPeriod = nextSession === "sang" ? 1 : 2;
                setBuoi(nextSession);
                setTietBatDau(firstPeriod);
                setTietKetThuc(firstPeriod);
              }}
            >
              <option value="sang">Sáng</option>
              <option value="chieu">Chiều</option>
            </select>
          </div>

          <div style={{ display: "flex", gap: 12 }}>
            <div className="sua-group" style={{ flex: 1 }}>
              <label htmlFor="leave-period-start">Từ tiết:</label>
              <select
                id="leave-period-start"
                value={tietBatDau}
                onChange={(event) => {
                  const nextPeriod = Number(event.target.value);
                  setTietBatDau(nextPeriod);
                  if (tietKetThuc < nextPeriod) setTietKetThuc(nextPeriod);
                }}
              >
                {periods.map((period) => (
                  <option key={period} value={period}>Tiết {period}</option>
                ))}
              </select>
            </div>
            <div className="sua-group" style={{ flex: 1 }}>
              <label htmlFor="leave-period-end">Đến tiết:</label>
              <select
                id="leave-period-end"
                value={tietKetThuc}
                onChange={(event) => setTietKetThuc(Number(event.target.value))}
              >
                {endPeriods.map((period) => (
                  <option key={period} value={period}>Tiết {period}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="sua-group">
            <label htmlFor="leave-reason">Lý do xin nghỉ:</label>
            <textarea
              id="leave-reason"
              value={lyDo}
              onChange={(event) => setLyDo(event.target.value)}
              maxLength={1000}
              rows={3}
              required
            />
          </div>

          <AttendanceProofField value={minhChung} onChange={setMinhChung} disabled={submitting} />

          {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}

          <div className="modal-buttons">
            <button type="button" onClick={onClose} disabled={submitting}>
              Hủy
            </button>
            <button type="submit" disabled={submitting}>
              {submitting ? "Đang gửi..." : "Gửi đơn"}
            </button>
          </div>
        </motion.form>
      </motion.div>
    </ModalPortal>
  );
}
