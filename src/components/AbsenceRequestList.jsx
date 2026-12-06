import { useEffect, useState } from "react";
import ImageLightbox from "./ImageLightbox";
import { subscribeToPendingAbsenceRequests } from "../storage";

export default function AbsenceRequestList({ students, isAdmin, onReview }) {
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState("");
  const [xemAnh, setXemAnh] = useState(null);

  useEffect(() => {
    if (!isAdmin) return undefined;
    return subscribeToPendingAbsenceRequests(
      (nextRequests) => {
        setRequests(nextRequests);
        setError("");
      },
      (subscriptionError) => {
        console.error("Lỗi tải đơn xin nghỉ:", subscriptionError);
        setError("Không thể tải danh sách đơn xin nghỉ.");
      }
    );
  }, [isAdmin]);

  if (!isAdmin) return null;

  return (
    <>
      <section
        aria-label="Danh sách đơn chờ duyệt"
        style={{
          padding: 16,
          marginBottom: 18,
          border: "1px solid #cbd5e1",
          borderRadius: 12,
          background: "#f8fafc",
        }}
      >
        <h3 style={{ margin: "0 0 12px" }}>
          📨 Danh sách đơn chờ duyệt ({requests.length})
        </h3>
        {error ? (
          <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>
        ) : requests.length === 0 ? (
          <p style={{ margin: 0, color: "#64748b" }}>Hiện không có đơn chờ duyệt.</p>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 22 }}>
            {requests.map((request) => {
              const student = students.find((item) => item.id === request.studentId);
              const tenBuoi = request.buoi === "sang" ? "Sáng" : "Chiều";

              return (
                <li key={request.id} style={{ marginBottom: 14 }}>
                  <div>
                    <b>{student?.name || request.studentId}</b>
                    {" — "}
                    {request.date} · Buổi {tenBuoi}, tiết{" "}
                    {request.tietBatDau}
                    {request.tietKetThuc !== request.tietBatDau &&
                      `–${request.tietKetThuc}`}
                    {" — ⏳ Chờ duyệt"}
                  </div>
                  <p style={{ margin: "4px 0" }}>Lý do: {request.lyDo}</p>
                  <button
                    type="button"
                    onClick={() => setXemAnh(request.minhChung)}
                    disabled={!request.minhChung}
                  >
                    📎 Xem minh chứng
                  </button>
                  <button
                    type="button"
                    onClick={() => onReview(request.id, "duyet")}
                    disabled={!request.minhChung}
                    style={{ marginLeft: 8 }}
                  >
                    ✅ Duyệt
                  </button>
                  <button
                    type="button"
                    onClick={() => onReview(request.id, "tuChoi")}
                    style={{ marginLeft: 8 }}
                  >
                    ❌ Từ chối
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {xemAnh && (
        <ImageLightbox
          src={xemAnh}
          alt="Ảnh minh chứng đơn xin nghỉ"
          onClose={() => setXemAnh(null)}
        />
      )}
    </>
  );
}
