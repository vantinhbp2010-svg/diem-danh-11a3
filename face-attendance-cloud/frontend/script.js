(() => {
  "use strict";

  const config = window.APP_CONFIG || {};
  const apiUrl = String(config.apiUrl || "").replace(/\/+$/, "");
  const supabaseUrl = config.supabaseUrl;
  const supabaseAnonKey = config.supabaseAnonKey;
  const $ = (selector) => document.querySelector(selector);

  const elements = {
    loginView: $("#login-view"),
    workspace: $("#workspace"),
    loginForm: $("#login-form"),
    loginMessage: $("#login-message"),
    accountLabel: $("#account-label"),
    logoutButton: $("#logout-button"),
    serviceStatus: $("#service-status"),
    video: $("#camera-video"),
    overlay: $("#overlay-canvas"),
    capture: $("#capture-canvas"),
    placeholder: $("#camera-placeholder"),
    cameraSelect: $("#camera-select"),
    cameraIndicator: $("#camera-indicator"),
    startCamera: $("#start-camera"),
    stopCamera: $("#stop-camera"),
    switchCamera: $("#switch-camera"),
    scanMessage: $("#scan-message"),
    recognitionCount: $("#recognized-count"),
    recognitionList: $("#recognition-list"),
    registerForm: $("#register-form"),
    registerSubmit: $("#register-submit"),
    registerMessage: $("#register-message"),
    historyBody: $("#history-body"),
    historyMessage: $("#history-message"),
    refreshHistory: $("#refresh-history"),
    toast: $("#toast"),
  };

  let supabaseClient = null;
  let session = null;
  let stream = null;
  let cameraFacing = "environment";
  let recognitionTimer = null;
  let historyTimer = null;
  let recognitionController = null;
  let recognitionBusy = false;
  let toastTimer = null;
  let lastMatches = [];
  const attendanceSeen = new Map();

  function setMessage(element, message, kind = "") {
    element.textContent = message;
    element.classList.toggle("is-error", kind === "error");
    element.classList.toggle("is-success", kind === "success");
  }

  function showToast(message, kind = "") {
    elements.toast.textContent = message;
    elements.toast.classList.toggle("is-error", kind === "error");
    elements.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
  }

  function setAuthenticatedView(isAuthenticated, email = "") {
    elements.loginView.hidden = isAuthenticated;
    elements.workspace.hidden = !isAuthenticated;
    elements.logoutButton.hidden = !isAuthenticated;
    elements.accountLabel.textContent = isAuthenticated ? email : "Chưa đăng nhập";
  }

  async function apiRequest(path, options = {}) {
    if (!session?.access_token) throw new Error("Vui lòng đăng nhập lại.");
    if (!apiUrl) throw new Error("Chưa cấu hình URL của backend.");
    const response = await fetch(`${apiUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(options.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body.detail || body.error || `API lỗi (${response.status}).`);
    }
    return body;
  }

  async function checkApi() {
    const label = elements.serviceStatus.querySelector("span:last-child");
    if (!apiUrl) {
      elements.serviceStatus.classList.remove("is-online");
      elements.serviceStatus.classList.add("is-offline");
      label.textContent = "Chưa cấu hình API URL";
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/`, { cache: "no-store" });
      if (!response.ok) throw new Error("Backend chưa phản hồi.");
      const health = await response.json();
      const ready = health.status === "ok";
      elements.serviceStatus.classList.toggle("is-online", ready);
      elements.serviceStatus.classList.toggle("is-offline", !ready);
      label.textContent = ready ? "API đang hoạt động" : "API đang khởi động";
    } catch (error) {
      elements.serviceStatus.classList.remove("is-online");
      elements.serviceStatus.classList.add("is-offline");
      label.textContent = "Không kết nối được API";
    }
  }

  async function login(event) {
    event.preventDefault();
    setMessage(elements.loginMessage, "Đang đăng nhập...");
    const email = $("#login-email").value.trim();
    const password = $("#login-password").value;
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      session = data.session;
      setAuthenticatedView(true, data.user.email || email);
      setMessage(elements.loginMessage, "");
      await checkApi();
    } catch (error) {
      setMessage(elements.loginMessage, error.message || "Không thể đăng nhập.", "error");
    }
  }

  async function logout() {
    await stopCamera();
    try {
      const { error } = await supabaseClient.auth.signOut();
      if (error) throw error;
    } catch (error) {
      showToast(`Không thể đăng xuất: ${error.message}`, "error");
    }
  }

  function setActivePanel(name) {
    document.querySelectorAll(".tab-button").forEach((button) => {
      const selected = button.dataset.panel === name;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      const selected = panel.dataset.content === name;
      panel.classList.toggle("is-visible", selected);
      panel.hidden = !selected;
    });

    if (name === "history") {
      void refreshHistory();
      clearInterval(historyTimer);
      historyTimer = setInterval(() => void refreshHistory(), 3000);
    } else {
      clearInterval(historyTimer);
      historyTimer = null;
    }
  }

  async function listCameras() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === "videoinput");
    const selected = elements.cameraSelect.value;
    elements.cameraSelect.replaceChildren();
    if (!cameras.length) {
      const option = new Option("Không tìm thấy camera", "");
      elements.cameraSelect.add(option);
      return;
    }
    cameras.forEach((camera, index) => {
      elements.cameraSelect.add(new Option(camera.label || `Camera ${index + 1}`, camera.deviceId));
    });
    if (cameras.some((camera) => camera.deviceId === selected)) {
      elements.cameraSelect.value = selected;
    }
  }

  async function openCamera(constraints) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Trình duyệt không hỗ trợ truy cập camera.");
    }
    const nextStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: constraints,
    });
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = nextStream;
    elements.video.srcObject = stream;
    await elements.video.play();
    elements.placeholder.hidden = true;
    elements.cameraIndicator.textContent = "Đang quét";
    elements.cameraIndicator.classList.add("pill-live");
    elements.startCamera.hidden = true;
    elements.stopCamera.hidden = false;
    setMessage(elements.scanMessage, "Camera đã bật. Đang quét và gửi frame theo chu kỳ.");
    await listCameras();
    startRecognitionLoop();
  }

  async function startCamera() {
    setMessage(elements.scanMessage, "Đang xin quyền truy cập camera...");
    try {
      const deviceId = elements.cameraSelect.value;
      const constraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 480 }, height: { ideal: 360 } }
        : { facingMode: { ideal: cameraFacing }, width: { ideal: 480 }, height: { ideal: 360 } };
      await openCamera(constraints);
    } catch (error) {
      setMessage(elements.scanMessage, `Không bật được camera: ${error.message}`, "error");
    }
  }

  async function stopCamera() {
    clearInterval(recognitionTimer);
    recognitionTimer = null;
    recognitionController?.abort();
    recognitionController = null;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    elements.video.srcObject = null;
    elements.placeholder.hidden = false;
    elements.cameraIndicator.textContent = "Đang tắt";
    elements.cameraIndicator.classList.remove("pill-live");
    elements.startCamera.hidden = false;
    elements.stopCamera.hidden = true;
    const context = elements.overlay.getContext("2d");
    context?.clearRect(0, 0, elements.overlay.width, elements.overlay.height);
    setMessage(elements.scanMessage, "Camera đã tắt.");
  }

  async function changeCamera() {
    cameraFacing = cameraFacing === "environment" ? "user" : "environment";
    if (!stream) return;
    elements.cameraSelect.value = "";
    try {
      await openCamera({
        facingMode: { ideal: cameraFacing },
        width: { ideal: 480 },
        height: { ideal: 360 },
      });
    } catch (error) {
      setMessage(elements.scanMessage, `Không đổi được camera: ${error.message}`, "error");
    }
  }

  function drawMatches(matches) {
    const canvas = elements.overlay;
    const video = elements.video;
    if (!video.videoWidth || !video.videoHeight) return;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    const scaleX = canvas.width / 480;
    const scaleY = canvas.height / 360;
    matches.forEach((match) => {
      if (!Array.isArray(match.bbox) || match.bbox.length !== 4) return;
      const [x1, y1, x2, y2] = match.bbox.map(Number);
      const x = x1 * scaleX;
      const y = y1 * scaleY;
      const width = (x2 - x1) * scaleX;
      const height = (y2 - y1) * scaleY;
      context.strokeStyle = "#48e3ad";
      context.lineWidth = Math.max(2, canvas.width / 320);
      context.strokeRect(x, y, width, height);
      const label = `${match.name || match.user_id} · ${Math.round((match.confidence || 0) * 100)}%`;
      context.font = `600 ${Math.max(14, canvas.width / 45)}px DM Sans, sans-serif`;
      const labelWidth = context.measureText(label).width + 16;
      const labelY = Math.max(0, y - 30);
      context.fillStyle = "#123f38";
      context.fillRect(x, labelY, labelWidth, 27);
      context.fillStyle = "#effff9";
      context.fillText(label, x + 8, labelY + 19);
    });
  }

  function renderMatches(matches) {
    lastMatches = matches;
    elements.recognitionCount.textContent = String(matches.length);
    if (!matches.length) {
      elements.recognitionList.innerHTML = '<p class="empty-state">Chưa nhận diện được khuôn mặt đã đăng ký.</p>';
      return;
    }
    elements.recognitionList.replaceChildren();
    matches.forEach((match) => {
      const row = document.createElement("div");
      row.className = "recognition-item";
      const identity = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = match.name || match.user_id;
      const id = document.createElement("small");
      id.textContent = match.user_id;
      identity.append(name, id);
      const confidence = document.createElement("span");
      confidence.className = "confidence";
      confidence.textContent = `${Math.round((match.confidence || 0) * 100)}%`;
      row.append(identity, confidence);
      elements.recognitionList.append(row);
    });
  }

  async function recognizeFrame() {
    if (recognitionBusy || !stream || elements.video.readyState < 2) return;
    recognitionBusy = true;
    const controller = new AbortController();
    recognitionController = controller;
    try {
      const captureContext = elements.capture.getContext("2d", { willReadFrequently: false });
      captureContext.drawImage(elements.video, 0, 0, 480, 360);
      const blob = await new Promise((resolve) => elements.capture.toBlob(resolve, "image/jpeg", 0.7));
      if (!blob) throw new Error("Không tạo được ảnh từ camera.");
      const formData = new FormData();
      formData.append("image", blob, "camera.jpg");
      const result = await apiRequest("/recognize", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      const matches = Array.isArray(result.results)
        ? result.results
        : result.matched
          ? [result]
          : [];
      drawMatches(matches);
      renderMatches(matches);
      matches.forEach((match) => {
        const key = `${match.user_id}:${Math.floor(Date.now() / 60000)}`;
        if (match.attendance_recorded && !attendanceSeen.has(key)) {
          attendanceSeen.set(key, Date.now());
          showToast(`Đã ghi nhận: ${match.name} (${match.user_id})`);
        }
      });
      for (const [key, seenAt] of attendanceSeen) {
        if (Date.now() - seenAt > 120_000) attendanceSeen.delete(key);
      }
      setMessage(elements.scanMessage, `Đã xử lý ${matches.length} khuôn mặt khớp.`);
    } catch (error) {
      if (error.name !== "AbortError") {
        if (error.message.includes("đăng nhập") || error.message.includes("cấp quyền")) {
          setMessage(elements.scanMessage, error.message, "error");
        } else {
          setMessage(elements.scanMessage, `Lỗi nhận diện: ${error.message}`, "error");
        }
      }
    } finally {
      if (recognitionController === controller) recognitionController = null;
      recognitionBusy = false;
    }
  }

  function startRecognitionLoop() {
    clearInterval(recognitionTimer);
    void recognizeFrame();
    recognitionTimer = setInterval(() => void recognizeFrame(), 500);
  }

  async function registerFace(event) {
    event.preventDefault();
    setMessage(elements.registerMessage, "");
    const formData = new FormData(elements.registerForm);
    const image = formData.get("image");
    if (!(image instanceof File) || !image.size) {
      setMessage(elements.registerMessage, "Vui lòng chọn ảnh chân dung.", "error");
      return;
    }
    elements.registerSubmit.disabled = true;
    elements.registerSubmit.textContent = "Đang xử lý ảnh...";
    try {
      const response = await apiRequest("/register", { method: "POST", body: formData });
      setMessage(
        elements.registerMessage,
        `Đã đăng ký ${response.name} (${response.user_id}).`,
        "success"
      );
      elements.registerForm.reset();
      showToast(`Đăng ký thành công: ${response.name}`);
    } catch (error) {
      setMessage(elements.registerMessage, error.message, "error");
    } finally {
      elements.registerSubmit.disabled = false;
      elements.registerSubmit.textContent = "Đăng ký khuôn mặt";
    }
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value || "");
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "medium",
    }).format(date);
  }

  async function refreshHistory() {
    try {
      const response = await apiRequest("/history");
      const items = Array.isArray(response.items) ? response.items : [];
      elements.historyBody.replaceChildren();
      if (!items.length) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 4;
        cell.className = "table-empty";
        cell.textContent = "Chưa có dữ liệu.";
        row.append(cell);
        elements.historyBody.append(row);
      } else {
        items.forEach((item) => {
          const row = document.createElement("tr");
          [
            formatDate(item.created_at),
            item.user_id,
            item.name,
            `${Math.round((Number(item.confidence) || 0) * 100)}%`,
          ].forEach((value) => {
            const cell = document.createElement("td");
            cell.textContent = String(value ?? "");
            row.append(cell);
          });
          elements.historyBody.append(row);
        });
      }
      setMessage(elements.historyMessage, `Cập nhật lúc ${formatDate(new Date().toISOString())}.`);
    } catch (error) {
      setMessage(elements.historyMessage, error.message, "error");
    }
  }

  function setup() {
    if (!window.supabase?.createClient || !supabaseUrl || !supabaseAnonKey || !apiUrl) {
      setMessage(
        elements.loginMessage,
        "Thiếu cấu hình frontend. Kiểm tra API URL, Supabase URL và publishable/anon key.",
        "error"
      );
      return;
    }

    supabaseClient = window.supabase.createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });

    elements.loginForm.addEventListener("submit", (event) => void login(event));
    elements.logoutButton.addEventListener("click", () => void logout());
    elements.startCamera.addEventListener("click", () => void startCamera());
    elements.stopCamera.addEventListener("click", () => void stopCamera());
    elements.switchCamera.addEventListener("click", () => void changeCamera());
    elements.cameraSelect.addEventListener("change", () => {
      if (stream) void startCamera();
    });
    elements.registerForm.addEventListener("submit", (event) => void registerFace(event));
    elements.refreshHistory.addEventListener("click", () => void refreshHistory());
    document.querySelectorAll(".tab-button").forEach((button) => {
      button.addEventListener("click", () => setActivePanel(button.dataset.panel));
    });
    navigator.mediaDevices?.addEventListener?.("devicechange", () => void listCameras());
    window.addEventListener("beforeunload", () => {
      clearInterval(recognitionTimer);
      clearInterval(historyTimer);
      stream?.getTracks().forEach((track) => track.stop());
    });

    supabaseClient.auth.getSession().then(({ data }) => {
      session = data.session;
      setAuthenticatedView(Boolean(session), session?.user?.email || "");
      if (session) void checkApi();
    });
    supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      session = nextSession;
      setAuthenticatedView(Boolean(session), session?.user?.email || "");
      if (!session) {
        void stopCamera();
        clearInterval(historyTimer);
        historyTimer = null;
      }
    });
    void checkApi();
  }

  setup();
})();
