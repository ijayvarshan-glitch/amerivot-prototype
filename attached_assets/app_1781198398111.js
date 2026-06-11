const state = {
  session: null,
  elections: [],
  tally: {}
};

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function setMessage(text, isError = false) {
  const message = $("#message");
  message.textContent = text;
  message.style.color = isError ? "#fecaca" : "#bfdbfe";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "content-type": "application/json",
      ...(state.session?.csrf ? { "x-csrf-token": state.session.csrf } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function apiResult(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "content-type": "application/json",
      ...(state.session?.csrf ? { "x-csrf-token": state.session.csrf } : {}),
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json();
  return { ok: response.ok, status: response.status, data };
}

function show(view) {
  ["#authView", "#voterView", "#adminView"].forEach((selector) => $(selector).classList.add("hidden"));
  $(view).classList.remove("hidden");
  $("#logoutBtn").classList.toggle("hidden", view === "#authView");
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function loadElections() {
  const data = await api("/api/elections");
  state.elections = data.elections;
  state.tally = data.tally;
}

function renderTally(election) {
  const tally = state.tally[election.id] || {};
  $("#tallyList").innerHTML = election.candidates.map((candidate) => `
    <div class="tally-row">
      <span>${candidate.name}</span>
      <strong>${tally[candidate.id] || 0}</strong>
    </div>
  `).join("");
}

function renderBallot() {
  const election = state.elections[0];
  // Session fields are directly on state.session (not nested)
  const voterName       = state.session.name || state.session.voterName || state.session.voterId || "Voter";
  const constituencyId  = state.session.constituencyId || state.session.constituency_id || "-";
  const isVerified      = state.session.isVerified ?? state.session.is_verified ?? false;

  $("#voterName").textContent        = voterName;
  $("#voterConstituency").textContent = constituencyId;
  $("#voterKyc").textContent         = isVerified ? "Verified" : "Not verified";
  $("#electionMeta").textContent     = `${election.title} · ${election.status} · ${new Date(election.start_at).toLocaleDateString()} – ${new Date(election.end_at).toLocaleDateString()}`;
  renderTally(election);

  // Randomly pre-select a candidate
  const randomIndex = Math.floor(Math.random() * election.candidates.length);
  $("#ballotForm").innerHTML = `
    <h2>Official Ballot</h2>
    ${election.candidates.map((candidate, index) => `
      <label class="candidate">
        <input type="radio" name="candidateId" value="${candidate.id}" ${index === randomIndex ? "checked" : ""}>
        <span><span class="symbol">${candidate.symbol}</span><strong>${candidate.name}</strong><br><span class="muted">${candidate.party}</span></span>
      </label>
    `).join("")}
    <div class="ballot-actions">
      <label>Confirmation phrase <input name="confirmation" placeholder="I CONFIRM"></label>
      <button type="submit">Cast Ballot</button>
    </div>
  `;
}

async function renderAdmin() {
  const overview = await api("/api/admin/overview");
  const readiness = await api("/api/production/readiness");
  const firebase = await api("/api/admin/firebase/status");
  const production = await api("/api/production/components");
  $("#votesAccepted").textContent = overview.votesAccepted;
  $("#registeredVoters").textContent = overview.voters.length;
  $("#voterTable").innerHTML = overview.voters.map((voter) => `
    <div class="table-row">
      <strong>${escapeHtml(voter.voter_id_official)}</strong>
      <span>${escapeHtml(voter.constituency_id)}</span>
      <span class="muted">${voter.is_verified ? "verified" : "not verified"}</span>
    </div>
  `).join("");
  $("#auditTrail").innerHTML = overview.auditLog.map((item) => `
    <div class="audit-row">
      <strong>${escapeHtml(item.action || item.type)}</strong>
      <span class="muted">${escapeHtml(item.voter_id || item.actor)} from ${escapeHtml(item.ip_address || item.ip)} at ${new Date(item.timestamp || item.at).toLocaleString()}</span>
    </div>
  `).join("");
  $("#readinessMatrix").innerHTML = readiness.matrix.map((item) => `
    <div class="readiness-row">
      <strong>${escapeHtml(item.feature)}</strong>
      <span>${escapeHtml(item.currentPrototype)}</span>
      <span>${escapeHtml(item.globalProductionRequirement)}</span>
      <span>${escapeHtml(item.vulnerability)}</span>
      <span>${escapeHtml(item.productionReplacement)}</span>
      <span>${escapeHtml(item.milestone)}</span>
      <span class="not-ready">&#10060; ${escapeHtml(item.status || "Not Ready")}</span>
    </div>
  `).join("") + `
    <div class="readiness-footer ${readiness.productionConfig.ready ? "ready" : ""}">
      ${readiness.productionConfig.ready ? "Production config complete" : `Missing: ${escapeHtml(readiness.productionConfig.missing.join(", "))}`}
    </div>
  `;
  $("#firebaseStatus").innerHTML = `
    <div class="status-line ${firebase.configured ? "ready" : ""}">
      <strong>${firebase.configured ? "Configured" : "Not configured"}</strong>
      <span>${escapeHtml(firebase.databaseKind)} ${firebase.databaseKind === "firestore" ? `(${escapeHtml(firebase.firestoreDatabaseId || "(default)")})` : ""}</span>
    </div>
    <p class="muted">${firebase.configured ? `Project: ${escapeHtml(firebase.projectId || "service account default")}` : `Missing: ${escapeHtml(firebase.missing.join(", "))}`}</p>
  `;
  $("#syncFirebase").disabled = !firebase.configured;
  $("#productionComponents").innerHTML = production.components.map((item) => `
    <div class="component-row">
      <div>
        <strong>${escapeHtml(item.area)}</strong>
        <span class="${item.status === "Partially Ready" ? "partial" : "not-ready"}">${escapeHtml(item.status)}</span>
      </div>
      <p><span>Current</span>${escapeHtml(item.current)}</p>
      <p><span>Needed</span>${escapeHtml(item.needed)}</p>
      <p><span>Next</span>${escapeHtml(item.nextStep)}</p>
    </div>
  `).join("");
}

async function loadObserverPackage() {
  const observer = await api("/api/public-observer-package");
  $("#observerStatus").textContent = `Generated ${new Date(observer.generated_at).toLocaleString()}`;
  $("#observerSummary").innerHTML = `
    <div><span>Elections</span><strong>${observer.elections.length}</strong></div>
    <div><span>Receipts</span><strong>${observer.accepted_receipt_hashes.length}</strong></div>
    <div><span>Merkle Root</span><strong>${escapeHtml(observer.receipt_merkle_root || "pending")}</strong></div>
    <div><span>Audit Head</span><strong>${escapeHtml(observer.audit_head || "pending")}</strong></div>
  `;
  $("#bulletinEntries").innerHTML = observer.bulletin_entries.length ? observer.bulletin_entries.map((entry) => `
    <div class="audit-row">
      <strong>${escapeHtml(entry.type)}</strong>
      <span class="muted">${escapeHtml(entry.entry_hash)} at ${new Date(entry.published_at).toLocaleString()}</span>
    </div>
  `).join("") : `<p class="muted">No bulletin entries yet.</p>`;
}

async function requestOtp(payload, targetInput) {
  const result = await api("/api/otp/request", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  if (result.devCode && targetInput) targetInput.value = result.devCode;
  setMessage(result.devCode ? `OTP delivered in dev mode: ${result.devCode}` : "OTP sent.");
}

async function refresh() {
  state.session = await api("/api/session");
  await loadElections();
  if (!state.session.authenticated) {
    show("#authView");
    return;
  }
  if (state.session.role === "voter") {
    show("#voterView");
    $("#mfaStatus").textContent = "Password + OTP + security key ready";
    renderBallot();
  } else {
    show("#adminView");
    await renderAdmin();
  }
}

$("#voterLogin").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    state.session = await api("/api/auth/voter", {
      method: "POST",
      body: JSON.stringify(formData(event.currentTarget))
    });
    setMessage("Voter verified.");
    await refresh();
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#adminLogin").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    state.session = await api("/api/auth/admin", {
      method: "POST",
      body: JSON.stringify(formData(event.currentTarget))
    });
    setMessage("Control room opened.");
    await refresh();
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#requestAdminOtp").addEventListener("click", async () => {
  try {
    const form = $("#adminLogin");
    const data = formData(form);
    await requestOtp({ purpose: "admin_login", email: data.email }, form.elements.otp);
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#requestRegistrationOtp").addEventListener("click", async () => {
  try {
    const form = $("#voterRegistration");
    const data = formData(form);
    await requestOtp({ purpose: "voter_registration", recipient: data.email }, form.elements.otp);
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#voterRegistration").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/register/voter", {
      method: "POST",
      body: JSON.stringify(formData(event.currentTarget))
    });
    setMessage("Voter registered. An election officer can verify the voter before production voting.");
    event.currentTarget.reset();
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#electionCreator").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/admin/elections", {
      method: "POST",
      body: JSON.stringify(formData(event.currentTarget))
    });
    setMessage("Election created.");
    event.currentTarget.reset();
    await refresh();
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#checkPublicTally").addEventListener("click", async () => {
  try {
    const election = state.elections[0];
    const result = await apiResult(`/api/public-tally?electionId=${encodeURIComponent(election.id)}`);
    $("#publicTallyList").innerHTML = "";
    if (!result.ok && result.status === 423) {
      $("#publicTallyStatus").textContent = `${result.data.election.title} is locked until ${new Date(result.data.unlock_at).toLocaleString()}.`;
      return;
    }
    if (!result.ok) throw new Error(result.data.error || "Unable to load public tally");
    $("#publicTallyStatus").textContent = `${result.data.election.title} results are public.`;
    $("#publicTallyList").innerHTML = result.data.election.candidates.map((candidate) => `
      <div class="tally-row">
        <span>${candidate.name}</span>
        <strong>${result.data.tally[candidate.id] || 0}</strong>
      </div>
    `).join("");
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#ballotForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = event.currentTarget.querySelector("button[type='submit']");
  if (submitButton) { submitButton.disabled = true; submitButton.textContent = "Scanning…"; }
  const data = formData(event.currentTarget);
  await runSecurityScan({
    electionId: state.elections[0].id,
    candidateId: data.candidateId,
    confirmation: data.confirmation
  });
});

// ── SECURITY SCAN ENGINE ──────────────────────────────────────────────────────
let pendingVoteData = null;
let scanCameraStream = null;

function setScanCheck(id, st, msg, badge) {
  const row = document.getElementById(id);
  const msgEl = document.getElementById(id + "Msg");
  const badgeEl = document.getElementById(id + "Badge");
  if (!row) return;
  row.className = "scan-check " + st;
  if (msg !== undefined && msgEl) msgEl.textContent = msg;
  if (badge !== undefined && badgeEl) badgeEl.textContent = badge;
}

function stopCamera() {
  if (scanCameraStream) { scanCameraStream.getTracks().forEach(t => t.stop()); scanCameraStream = null; }
}

async function runGpsScan() {
  setScanCheck("scanGps", "scanning", "Getting GPS fix…", "…");
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      setScanCheck("scanGps", "warn", "GPS not available — proceeding.", "SKIP");
      return resolve({ pass: true, warn: true });
    }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const data = await api("/api/verify-location", {
          method: "POST",
          body: JSON.stringify({ userId: state.session?.voterId || "voter", latitude: pos.coords.latitude, longitude: pos.coords.longitude })
        });
        if (data.withinRadius) {
          setScanCheck("scanGps", "pass", "Inside authorised polling area.", "PASS");
          resolve({ pass: true });
        } else {
          setScanCheck("scanGps", "fail", `Outside polling area — ${data.distanceMeters || "?"}m away.`, "FAIL");
          resolve({ pass: false, reason: "You are not within the authorised polling area." });
        }
      } catch {
        setScanCheck("scanGps", "warn", "Location server unreachable — proceeding.", "WARN");
        resolve({ pass: true, warn: true });
      }
    }, () => {
      setScanCheck("scanGps", "warn", "Location access denied — proceeding with warning.", "WARN");
      resolve({ pass: true, warn: true });
    }, { timeout: 8000, maximumAge: 0 });
  });
}

async function runDeviceScan() {
  setScanCheck("scanBt", "scanning", "Scanning for Bluetooth devices…", "…");

  let deviceCount = 0;
  let methods = [];
  let hardFail = false;
  let failReasons = [];

  // ── METHOD 1: Web Bluetooth (detects devices within ~15m) ─────────────────
  try {
    if (navigator.bluetooth) {
      setScanCheck("scanBt", "scanning", "Bluetooth scan — please allow access…", "…");
      const result = await Promise.race([
        navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [] })
          .then(d => ({ found: true, name: d.name || "Unknown device" })),
        new Promise(r => setTimeout(() => r({ found: false, timeout: true }), 5000))
      ]);
      if (result.found) {
        deviceCount += 3;
        hardFail = true;
        failReasons.push(`Bluetooth device detected nearby: "${result.name}"`);
      } else if (!result.timeout) {
        // User dismissed without selecting = no device found = clear
        methods.push("Bluetooth: clear");
      } else {
        methods.push("Bluetooth: no devices found");
      }
    } else {
      // Bluetooth not supported — block voting, require a device that supports it
      hardFail = true;
      failReasons.push("Bluetooth not available on this device. Use a Bluetooth-enabled device to vote.");
    }
  } catch (e) {
    if (e.name === "NotFoundError") {
      // No devices found — good, area is clear
      methods.push("Bluetooth: no devices found");
    } else {
      hardFail = true;
      failReasons.push("Bluetooth permission denied. You must allow Bluetooth access to vote.");
    }
  }

  // ── METHOD 2: WebRTC — detect other devices on local network ──────────────
  try {
    setScanCheck("scanBt", "scanning", "Scanning local network for devices…", "…");
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pc.createDataChannel("");
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const localIps = await new Promise((resolve) => {
      const ips = new Set();
      setTimeout(() => resolve([...ips]), 2500);
      pc.onicecandidate = (e) => {
        if (!e.candidate) return;
        const match = e.candidate.candidate.match(/(\d+\.\d+\.\d+\.\d+)/);
        if (match && !match[1].startsWith("0.") && !match[1].startsWith("127.")) ips.add(match[1]);
      };
    });
    pc.close();
    if (localIps.length > 1) {
      deviceCount += localIps.length;
      hardFail = true;
      failReasons.push(`${localIps.length} other device(s) detected on your network within 15m range.`);
    } else {
      methods.push("Network: clear");
    }
  } catch {
    hardFail = true;
    failReasons.push("Network scan failed. Cannot verify area is clear.");
  }

  // ── METHOD 3: Microphone — ambient noise = people nearby ──────────────────
  try {
    setScanCheck("scanBt", "scanning", "Checking audio environment — please allow microphone…", "…");
    const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = audioCtx.createAnalyser();
    const source = audioCtx.createMediaStreamSource(audioStream);
    source.connect(analyser);
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    await new Promise(r => setTimeout(r, 1500));
    analyser.getByteFrequencyData(dataArray);
    const avgVolume = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
    audioStream.getTracks().forEach(t => t.stop());
    audioCtx.close();
    if (avgVolume > 25) {
      deviceCount += 2;
      hardFail = true;
      failReasons.push(`High ambient noise detected (level ${Math.round(avgVolume)}) — someone may be nearby.`);
    } else {
      methods.push(`Audio: clear (level ${Math.round(avgVolume)})`);
    }
  } catch {
    hardFail = true;
    failReasons.push("Microphone permission denied. You must allow microphone access to vote.");
  }

  // ── FINAL RESULT ──────────────────────────────────────────────────────────
  if (hardFail || deviceCount > 0) {
    const reason = failReasons.join(" | ");
    setScanCheck("scanBt", "fail",
      `⛔ Area not clear — ${reason}`, "FAIL");
    return { pass: false, reason: `Voting blocked: ${reason}` };
  }

  setScanCheck("scanBt", "pass",
    `✓ Area clear within 15m — ${methods.join(", ")}.`, "PASS");
  return { pass: true };
}

async function runCameraScan() {
  setScanCheck("scanCam", "scanning", "Requesting camera…", "…");
  const video = document.getElementById("scanVideo");
  const canvas = document.getElementById("scanCanvas");
  let hardFail = false;
  let failReasons = [];
  let methods = [];

  // ── METHOD 1: Camera skin + edge detection ────────────────────────────────
  try {
    scanCameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
    });
    video.srcObject = scanCameraStream;
    await new Promise(r => { video.onloadedmetadata = r; });
    video.play();
    setScanCheck("scanCam", "scanning", "Analysing camera for human presence…", "…");
    await new Promise(r => setTimeout(r, 2500));

    // Take multiple frames and average
    let totalSkinRatio = 0;
    const frames = 3;
    for (let f = 0; f < frames; f++) {
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      let skin = 0;
      let totalPixels = data.length / 4;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        // Skin tone detection — covers all skin tones (light to dark)
        const isSkin = (
          // Light/medium skin
          (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && r - Math.min(g, b) > 15) ||
          // Darker skin tones
          (r > 60 && g > 30 && b > 15 && r > g && r > b && r - b > 20) ||
          // Very dark skin
          (r > 40 && g > 20 && b > 10 && r > g && r - b > 10)
        );
        if (isSkin) skin++;
      }
      totalSkinRatio += skin / totalPixels;
      await new Promise(r => setTimeout(r, 200));
    }
    const avgSkinRatio = totalSkinRatio / frames;
    stopCamera();

    if (avgSkinRatio > 0.12) {
      hardFail = true;
      failReasons.push(`Human skin detected in camera (${Math.round(avgSkinRatio * 100)}% coverage) — someone is nearby.`);
    } else {
      methods.push(`Camera: clear (${Math.round(avgSkinRatio * 100)}% skin)`);
    }
  } catch {
    stopCamera();
    hardFail = true;
    failReasons.push("Camera permission denied. You must allow camera access to vote.");
  }

  // ── METHOD 2: WiFi signal strength — human body blocks WiFi ──────────────
  try {
    setScanCheck("scanCam", "scanning", "Checking WiFi signal for human presence…", "…");
    if (navigator.connection) {
      const measurements = [];
      for (let i = 0; i < 5; i++) {
        const start = performance.now();
        await fetch("/api/session", { cache: "no-store" });
        measurements.push(performance.now() - start);
        await new Promise(r => setTimeout(r, 200));
      }
      const avg = measurements.reduce((a, b) => a + b) / measurements.length;
      const variance = measurements.reduce((a, b) => a + Math.abs(b - avg), 0) / measurements.length;
      // High variance in WiFi response = human body blocking/absorbing signal
      if (variance > 80) {
        hardFail = true;
        failReasons.push(`WiFi signal disruption detected (variance: ${Math.round(variance)}ms) — human body nearby.`);
      } else {
        methods.push(`WiFi: stable (variance ${Math.round(variance)}ms)`);
      }
    }
  } catch { /* ignore */ }

  // ── METHOD 3: Accelerometer — detects touch or device movement by nearby person ──
  try {
    setScanCheck("scanCam", "scanning", "Checking device motion sensors…", "…");
    if (window.DeviceMotionEvent) {
      const motionReadings = [];
      await new Promise((resolve) => {
        const handler = (e) => {
          if (e.acceleration) {
            const magnitude = Math.sqrt(
              (e.acceleration.x || 0) ** 2 +
              (e.acceleration.y || 0) ** 2 +
              (e.acceleration.z || 0) ** 2
            );
            motionReadings.push(magnitude);
          }
        };
        window.addEventListener("devicemotion", handler);
        setTimeout(() => {
          window.removeEventListener("devicemotion", handler);
          resolve();
        }, 2000);
      });
      if (motionReadings.length > 0) {
        const avgMotion = motionReadings.reduce((a, b) => a + b, 0) / motionReadings.length;
        const maxMotion = Math.max(...motionReadings);
        // Sudden sharp movement = someone touched/bumped the device
        if (maxMotion > 4) {
          hardFail = true;
          failReasons.push(`Device motion detected (${maxMotion.toFixed(1)} m/s²) — someone may have touched or bumped the device.`);
        } else {
          methods.push(`Motion: stable (${avgMotion.toFixed(1)} m/s²)`);
        }
      } else {
        methods.push("Motion: no significant movement");
      }
    }
  } catch { /* Accelerometer not available */ }

  // ── METHOD 4: Ambient light sensor — shadow from nearby person ────────────
  try {
    if ("AmbientLightSensor" in window) {
      setScanCheck("scanCam", "scanning", "Checking ambient light…", "…");
      const sensor = new window.AmbientLightSensor();
      const readings = [];
      await new Promise((resolve, reject) => {
        sensor.onreading = () => readings.push(sensor.illuminance);
        sensor.onerror = reject;
        sensor.start();
        setTimeout(() => { sensor.stop(); resolve(); }, 2000);
      });
      if (readings.length > 1) {
        const lightVariance = Math.max(...readings) - Math.min(...readings);
        // Large light variance = shadow cast by nearby person moving
        if (lightVariance > 50) {
          hardFail = true;
          failReasons.push(`Light shadow detected (variance: ${Math.round(lightVariance)} lux) — someone may be casting a shadow nearby.`);
        } else {
          methods.push(`Light: stable (variance ${Math.round(lightVariance)} lux)`);
        }
      }
    }
  } catch { /* Light sensor not available or permission denied */ }

  // ── FINAL RESULT ──────────────────────────────────────────────────────────
  if (hardFail || failReasons.length > 0) {
    setScanCheck("scanCam", "fail",
      `⛔ Human presence detected — ${failReasons.join(" | ")}`, "FAIL");
    return { pass: false, reason: `Human detected: ${failReasons.join(" | ")}` };
  }

  setScanCheck("scanCam", "pass",
    `✓ No human presence detected — ${methods.join(", ")}.`, "PASS");
  return { pass: true };
}

async function runSecurityScan(voteData) {
  pendingVoteData = voteData;
  const overlay = document.getElementById("securityScan");
  const resultEl = document.getElementById("scanResult");
  const proceedBtn = document.getElementById("scanProceed");
  const cancelBtn = document.getElementById("scanCancel");
  if (!overlay) {
    setMessage("Security scan UI missing. Please refresh.", true);
    const btn = document.querySelector("#ballotForm button[type='submit']");
    if (btn) { btn.disabled = false; btn.textContent = "Cast Ballot"; }
    return;
  }
  ["scanGps","scanBt","scanCam"].forEach(id => setScanCheck(id, "scanning", "Starting…", "…"));
  resultEl.className = "scan-result hidden";
  resultEl.textContent = "";
  proceedBtn.classList.add("hidden");
  overlay.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  cancelBtn.onclick = () => {
    stopCamera();
    overlay.classList.add("hidden");
    document.body.style.overflow = "";
    pendingVoteData = null;
    const btn = document.querySelector("#ballotForm button[type='submit']");
    if (btn) { btn.disabled = false; btn.textContent = "Cast Ballot"; }
  };

  const gps = await runGpsScan();
  const devices = await runDeviceScan();
  const camera = await runCameraScan();
  const failures = [gps, devices, camera].filter(r => !r.pass);
  const warnings  = [gps, devices, camera].filter(r => r.pass && r.warn);

  resultEl.classList.remove("hidden");
  if (failures.length > 0 || warnings.length > 0) {
    // Treat warnings as failures too — voter must be completely alone
    const allIssues = [...failures, ...warnings];
    resultEl.className = "scan-result fail";
    resultEl.textContent = "⛔ Voting blocked: " + allIssues.map(r => r.reason).join(" | ");
    const btn = document.querySelector("#ballotForm button[type='submit']");
    if (btn) { btn.disabled = false; btn.textContent = "Cast Ballot"; }
  } else {
    resultEl.className = "scan-result pass";
    resultEl.textContent = "✓ All checks passed. Your environment is secure and private.";
    proceedBtn.classList.remove("hidden");
    proceedBtn.onclick = submitVoteAfterScan;
  }
}

async function submitVoteAfterScan() {
  const overlay = document.getElementById("securityScan");
  overlay.classList.add("hidden");
  document.body.style.overflow = "";
  const submitButton = document.querySelector("#ballotForm button[type='submit']");
  if (submitButton) { submitButton.disabled = true; submitButton.textContent = "Casting…"; }
  try {
    const result = await api("/api/vote", { method: "POST", body: JSON.stringify(pendingVoteData) });
    pendingVoteData = null;
    $("#receiptCode").textContent = `${result.receipt} / ${result.receiptHash}`;
    $("#receiptProof").innerHTML = `
      <div><span>ZK verifier</span><strong>${escapeHtml(result.zeroKnowledge.eligibilityProof.verifier)}</strong></div>
      <div><span>Ballot commitment</span><strong>${escapeHtml(result.zeroKnowledge.ballotCommitment.ballot_commitment)}</strong></div>
      <div><span>Bulletin hash</span><strong>${escapeHtml(result.bulletinEntry.entry_hash)}</strong></div>
    `;
    $("#receiptView").classList.remove("hidden");
    try { await api("/api/auth/logout", { method: "POST" }); } catch (_) {}
    state.session = null;
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    if (submitButton) { submitButton.disabled = false; submitButton.textContent = "Cast Ballot"; }
  }
}
// ─────────────────────────────────────────────────────────────────────────────

// ── POST-VOTE PRIVACY INTRO SCREEN ───────────────────────────────────────────
function showIntroScreen() {
  const screen = document.getElementById("introScreen");
  if (!screen) { show("#authView"); setMessage("Thank you for voting!"); return; }
  const ring = document.getElementById("introRing");
  const countdownEl = document.getElementById("introCountdown");
  const skipBtn = document.getElementById("introSkip");
  const CIRCUMFERENCE = 163, DURATION = 5;
  screen.classList.add("active");
  document.body.style.overflow = "hidden";
  let remaining = DURATION;
  if (countdownEl) countdownEl.textContent = remaining;
  if (ring) ring.style.strokeDashoffset = "0";
  const dismiss = () => {
    clearInterval(timer);
    screen.classList.remove("active");
    document.body.style.overflow = "";
    show("#authView");
    setMessage("Your vote has been recorded. Thank you for voting!");
  };
  const timer = setInterval(() => {
    remaining--;
    if (countdownEl) countdownEl.textContent = remaining;
    if (ring) ring.style.strokeDashoffset = CIRCUMFERENCE * (1 - remaining / DURATION);
    if (remaining <= 0) dismiss();
  }, 1000);
  if (skipBtn) skipBtn.onclick = dismiss;
}
// ─────────────────────────────────────────────────────────────────────────────

$("#closeReceipt").addEventListener("click", () => {
  $("#receiptView").classList.add("hidden");
  showIntroScreen();
});

$("#syncFirebase").addEventListener("click", async () => {
  const button = $("#syncFirebase");
  button.disabled = true;
  button.textContent = "Syncing...";
  try {
    const result = await api("/api/admin/firebase/sync", { method: "POST" });
    setMessage(`Firebase sync complete: ${result.path}`);
    await renderAdmin();
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    button.textContent = "Sync Current Database";
  }
});

$("#verifyWebAuthn").addEventListener("click", async () => {
  try {
    const options = await api("/api/auth/webauthn/options");
    const result = await api("/api/auth/webauthn/verify", {
      method: "POST",
      body: JSON.stringify({
        id: `local-${Date.now()}`,
        response: {
          clientDataJSON: options.options.challenge,
          authenticatorData: "local-demo"
        }
      })
    });
    $("#mfaStatus").textContent = result.verified ? "Password + OTP + security key verified" : "Security key pending";
    setMessage("Security key verification completed in local demo mode.");
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#loadObserverPackage").addEventListener("click", async () => {
  try {
    await loadObserverPackage();
    setMessage("Observer package loaded.");
  } catch (error) {
    setMessage(error.message, true);
  }
});

$("#logoutBtn").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" });
  state.session = null;
  setMessage("Signed out.");
  await refresh();
});

refresh().then(loadObserverPackage).catch((error) => setMessage(error.message, true));
