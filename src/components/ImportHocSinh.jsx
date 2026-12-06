import { useState } from "react";
import { saveDSLop } from "../lopStorage";
import { confirmToast } from "../utils/toast";

function taiFileMauExcel() {
  return import("xlsx").then((XLSX) => {
    const rows = [
      ["Họ và tên đệm", "Tên"],
      ["Nguyễn Văn", "An"],
      ["Trần Thị", "Bình"],
      ["Lê Văn", "Cường"],
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "DanhSachHocSinh");
    XLSX.writeFile(workbook, "Mau_Danh_Sach_Hoc_Sinh.xlsx");
  });
}

export default function ImportHocSinh({
  isAdmin = false,
  lopCode,
  existingStudentCount = 0,
  onImported,
}) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function docFileExcel(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    setPreview(null);
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Vui lòng chọn file có định dạng .xlsx.");
      event.target.value = "";
      return;
    }
    if (!lopCode?.trim() || lopCode.includes("/")) {
      setError("Vui lòng nhập mã lớp trước khi chọn file Excel.");
      event.target.value = "";
      return;
    }

    setIsLoading(true);
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error("File Excel không có trang tính.");
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: "",
        raw: false,
      });
      const importedStudents = rows
        .slice(1)
        .map((row) => {
          const hoVaTenDem = String(row[0] ?? "").trim();
          const ten = String(row[1] ?? "").trim();
          return `${hoVaTenDem} ${ten}`.trim();
        })
        .filter(Boolean)
        .map((name, index) => ({
          id: `${lopCode.trim()}-${String(index + 1).padStart(3, "0")}`,
          name,
          class: lopCode.trim(),
        }));

      if (importedStudents.length === 0) {
        throw new Error("Không tìm thấy học sinh nào sau dòng tiêu đề.");
      }
      setPreview({
        lopCode: lopCode.trim(),
        students: importedStudents,
        existingStudentCount,
      });
    } catch (readError) {
      console.error("Lỗi đọc file Excel học sinh:", readError);
      setError(readError.message || "Không thể đọc file Excel.");
    } finally {
      setIsLoading(false);
      event.target.value = "";
    }
  }

  async function xacNhanImport() {
    if (!isAdmin || !preview || isLoading) return;
    if (preview.existingStudentCount > 0) {
      const confirmed = await confirmToast({
        message:
          `Thay toàn bộ ${preview.existingStudentCount} học sinh hiện có của lớp ` +
          `${preview.lopCode} bằng ${preview.students.length} học sinh trong file? ` +
          "Mã học sinh có thể được gán lại; dữ liệu điểm danh cũ vẫn được giữ nguyên.",
        destructive: true,
        confirmText: "Thay danh sách",
      });
      if (!confirmed) return;
    }

    setError("");
    setIsLoading(true);
    try {
      await saveDSLop(preview.lopCode, preview.students);
      await onImported?.(preview.lopCode, preview.students.length);
      setPreview(null);
    } catch (saveError) {
      console.error("Lỗi lưu danh sách học sinh:", saveError);
      setError(saveError.message || "Không thể lưu danh sách học sinh.");
    } finally {
      setIsLoading(false);
    }
  }

  if (!isAdmin) return null;

  return (
    <section
      aria-label="Import danh sách học sinh từ Excel"
      style={{
        padding: 20,
        background: "#f8fafc",
        borderRadius: 14,
        marginTop: 20,
      }}
    >
      <h4>📥 Import danh sách học sinh từ Excel</h4>
      <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
        File mẫu có hai cột: <b>Họ và tên đệm</b> và <b>Tên</b>. Dòng đầu là
        tiêu đề; danh sách import sẽ thay thế toàn bộ học sinh hiện có của lớp.
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => {
            setError("");
            taiFileMauExcel().catch((downloadError) => {
              console.error("Lỗi tạo file mẫu Excel:", downloadError);
              setError("Không thể tạo file mẫu Excel.");
            });
          }}
          disabled={isLoading}
          style={{ background: "#3b82f6" }}
        >
          📥 Tải file mẫu
        </button>
        <label
          style={{
            display: "inline-block",
            padding: "8px 16px",
            background: isLoading
              ? "#94a3b8"
              : "linear-gradient(135deg, #667eea, #764ba2)",
            color: "white",
            borderRadius: 8,
            cursor: isLoading ? "not-allowed" : "pointer",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {isLoading ? "⏳ Đang xử lý..." : "📤 Tải file lên"}
          <input
            type="file"
            accept=".xlsx"
            onChange={docFileExcel}
            disabled={isLoading || !lopCode?.trim()}
            style={{ display: "none" }}
          />
        </label>
      </div>

      {!lopCode?.trim() && (
        <p style={{ color: "#b45309" }}>
          Nhập mã lớp trước khi tải file lên.
        </p>
      )}
      {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}

      {preview && preview.lopCode === lopCode?.trim() && (
        <div style={{ marginTop: 18 }}>
          <h4>
            Preview lớp {preview.lopCode} ({preview.students.length} học sinh)
          </h4>
          {preview.existingStudentCount > 0 && (
            <p role="alert" style={{ color: "#b45309" }}>
              Xác nhận sẽ thay danh sách hiện có gồm {preview.existingStudentCount} học sinh.
            </p>
          )}
          <div
            className="table-responsive"
            role="region"
            aria-label="Preview danh sách học sinh import"
            tabIndex={0}
            style={{ maxHeight: 360, overflowY: "auto" }}
          >
            <table>
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Mã HS</th>
                  <th>Họ tên</th>
                </tr>
              </thead>
              <tbody>
                {preview.students.map((student, index) => (
                  <tr key={student.id}>
                    <td>{index + 1}</td>
                    <td>{student.id}</td>
                    <td>{student.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={xacNhanImport}
            disabled={isLoading}
            style={{ marginTop: 12, background: "#10b981" }}
          >
            {isLoading ? "⏳ Đang import..." : "✅ Xác nhận Import"}
          </button>
        </div>
      )}
    </section>
  );
}
