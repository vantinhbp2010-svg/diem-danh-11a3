import "./TabCameraToanTruong.css";

const CAMERA_AI_URL = "https://tinhbpvn-diem-danh-ai.hf.space";

export default function TabCameraToanTruong() {
  return (
    <section
      className="tab-camera-toan-truong"
      aria-label="Hệ thống điểm danh AI toàn trường"
    >
      <header className="tab-camera-toan-truong__header">
        <h2>🤖 Hệ thống Điểm danh AI (Toàn trường)</h2>
        <a
          className="tab-camera-toan-truong__open"
          href={CAMERA_AI_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Mở toàn màn hình ↗
        </a>
      </header>
      <iframe
        className="tab-camera-toan-truong__frame"
        src={CAMERA_AI_URL}
        title="Hệ thống Điểm danh AI toàn trường"
        allow="camera; microphone"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </section>
  );
}
