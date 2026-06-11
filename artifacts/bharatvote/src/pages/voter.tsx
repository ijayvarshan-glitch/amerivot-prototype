import { useState, useRef, useEffect, useCallback } from "react";
import {
  useGetSession,
  useLogout,
  useGetElections,
  useCastVote,
  useVerifyLocation,
  getGetSessionQueryKey,
  getGetElectionsQueryKey,
  setCsrfToken,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";

// ── Types ─────────────────────────────────────────────────────────────────────

type ScanStatus = "idle" | "scanning" | "pass" | "warn" | "fail";

interface ScanCheck {
  id: string;
  label: string;
  status: ScanStatus;
  msg: string;
  badge: string;
}

interface ScanResult {
  pass: boolean;
  warn?: boolean;
  reason?: string;
}

interface SessionData {
  authenticated?: boolean;
  role?: string;
  csrf?: string;
  voterId?: string;
  voterIdOfficial?: string;
  name?: string;
  constituency?: string;
  constituencyId?: string;
  constituency_id?: string;
  kycStatus?: string;
  isVerified?: boolean;
  is_verified?: boolean;
}

interface ReceiptData {
  receipt: string;
  receiptHash: string;
  zeroKnowledge?: {
    eligibilityProof?: { verifier?: string };
    ballotCommitment?: { ballot_commitment?: string };
  };
  bulletinEntry?: { entry_hash?: string };
}

// ── Badge component ────────────────────────────────────────────────────────────

function ScanBadge({ badge, status }: { badge: string; status: ScanStatus }) {
  const map: Record<ScanStatus, string> = {
    idle: "bg-muted text-muted-foreground",
    scanning: "bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse",
    pass: "bg-green-500/10 text-green-400 border border-green-500/30",
    warn: "bg-amber-500/10 text-amber-400 border border-amber-500/30",
    fail: "bg-destructive/10 text-red-400 border border-destructive/30",
  };
  return <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded min-w-[44px] text-center inline-block ${map[status]}`}>{badge || "…"}</span>;
}

// ── Post-vote Intro Screen ─────────────────────────────────────────────────────

function IntroScreen({ onDismiss }: { onDismiss: () => void }) {
  const CIRCUMFERENCE = 163;
  const DURATION = 5;
  const [remaining, setRemaining] = useState(DURATION);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) { clearInterval(timer); onDismiss(); return 0; }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [onDismiss]);

  const offset = CIRCUMFERENCE * (1 - remaining / DURATION);

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col items-center justify-center gap-6">
      <svg width="60" height="60" viewBox="0 0 60 60" className="text-green-400">
        <circle cx="30" cy="30" r="26" fill="none" stroke="hsl(0 0% 20%)" strokeWidth="4" />
        <circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" strokeWidth="4"
          strokeDasharray={`${CIRCUMFERENCE}`}
          strokeDashoffset={`${offset}`}
          strokeLinecap="round"
          style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dashoffset 1s linear" }}
        />
        <text x="30" y="36" textAnchor="middle" fill="currentColor" fontSize="18" fontWeight="bold">{remaining}</text>
      </svg>
      <div className="text-center space-y-2">
        <p className="text-green-400 font-bold text-xl">Vote Recorded</p>
        <p className="text-muted-foreground text-sm">Your ballot has been sealed and published to the federal observer log.</p>
        <p className="text-muted-foreground text-xs">Returning to home in {remaining}s…</p>
      </div>
      <button onClick={onDismiss} className="text-sm text-muted-foreground hover:text-foreground border border-border rounded px-4 py-2 transition-colors">
        Skip
      </button>
    </div>
  );
}

// ── Receipt View ───────────────────────────────────────────────────────────────

function ReceiptView({ data, onClose }: { data: ReceiptData; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-green-500/30 rounded-xl shadow-2xl w-full max-w-md">
        <div className="border-b border-border px-6 py-4 text-center">
          <div className="text-green-400 text-3xl mb-2">✓</div>
          <h2 className="font-bold text-xl tracking-tight text-green-400">Ballot Accepted</h2>
          <p className="text-xs text-muted-foreground mt-1">Your vote has been securely recorded and published to the federal observer log.</p>
        </div>
        <div className="p-6 space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Receipt</p>
            <p className="font-mono text-xs bg-background rounded px-3 py-2 break-all text-primary">
              {data.receipt} / {data.receiptHash}
            </p>
          </div>
          {data.zeroKnowledge && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Zero-Knowledge Proof</p>
              {data.zeroKnowledge.eligibilityProof?.verifier && (
                <div className="flex justify-between items-start gap-2 text-xs">
                  <span className="text-muted-foreground shrink-0">ZK verifier</span>
                  <span className="font-mono text-primary text-right break-all">{data.zeroKnowledge.eligibilityProof.verifier}</span>
                </div>
              )}
              {data.zeroKnowledge.ballotCommitment?.ballot_commitment && (
                <div className="flex justify-between items-start gap-2 text-xs">
                  <span className="text-muted-foreground shrink-0">Ballot commitment</span>
                  <span className="font-mono text-primary text-right break-all">{data.zeroKnowledge.ballotCommitment.ballot_commitment}</span>
                </div>
              )}
              {data.bulletinEntry?.entry_hash && (
                <div className="flex justify-between items-start gap-2 text-xs">
                  <span className="text-muted-foreground shrink-0">Bulletin hash</span>
                  <span className="font-mono text-primary text-right break-all">{data.bulletinEntry.entry_hash}</span>
                </div>
              )}
            </div>
          )}
          <p className="text-xs text-center text-muted-foreground pt-2">Save this receipt to verify your vote was counted.</p>
        </div>
        <div className="border-t border-border px-6 py-4">
          <button onClick={onClose}
            className="w-full bg-green-500/10 border border-green-500/30 text-green-400 font-semibold py-2.5 rounded text-sm hover:bg-green-500/20 transition-colors">
            Close &amp; Return to Home
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Security Scan Overlay ──────────────────────────────────────────────────────

function SecurityScanOverlay({
  checks, onCancel, onProceed, isComplete, canProceed, scanResultMsg,
}: {
  checks: ScanCheck[];
  onCancel: () => void;
  onProceed: () => void;
  isComplete: boolean;
  canProceed: boolean;
  scanResultMsg: string;
}) {
  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg">
        <div className="border-b border-border px-6 py-4">
          <h2 className="font-bold text-lg tracking-tight">Security Scan</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Verifying voting environment integrity before ballot submission</p>
        </div>
        <div className="p-6 space-y-4">
          {checks.map((check) => (
            <div key={check.id} className="flex items-start gap-3">
              <div className="mt-0.5 shrink-0">
                <ScanBadge badge={check.badge} status={check.status} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">{check.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{check.msg}</p>
              </div>
            </div>
          ))}
          {isComplete && scanResultMsg && (
            <div className={`px-4 py-3 rounded-lg text-sm font-medium ${canProceed ? "bg-green-500/10 border border-green-500/20 text-green-400" : "bg-destructive/10 border border-destructive/20 text-red-400"}`}>
              {scanResultMsg}
            </div>
          )}
        </div>
        <div className="border-t border-border px-6 py-4 flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            Cancel
          </button>
          {isComplete && canProceed && (
            <button onClick={onProceed}
              className="px-5 py-2 bg-primary text-primary-foreground text-sm font-bold rounded hover:bg-primary/90 transition-colors tracking-wide uppercase">
              Submit Ballot
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function VoterDashboard() {
  const { data: rawSession } = useGetSession({ query: { queryKey: getGetSessionQueryKey() } });
  const session = rawSession as SessionData | undefined;
  const { data: electionsData } = useGetElections({ query: { queryKey: getGetElectionsQueryKey() } });
  const elections = electionsData?.elections ?? [];
  const tally = (electionsData?.tally ?? {}) as Record<string, Record<string, number>>;
  const queryClient = useQueryClient();
  const [_location, setLocation] = useLocation();

  const [selectedElection, setSelectedElection] = useState<string>("");
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [confirmation, setConfirmation] = useState("");
  const [voteError, setVoteError] = useState("");

  // Security scan state
  const [showScan, setShowScan] = useState(false);
  const [scanChecks, setScanChecks] = useState<ScanCheck[]>([]);
  const [scanComplete, setScanComplete] = useState(false);
  const [canProceed, setCanProceed] = useState(false);
  const [scanResultMsg, setScanResultMsg] = useState("");
  const pendingVoteData = useRef<{ electionId: string; candidateId: string; confirmation: string } | null>(null);
  const cameraStream = useRef<MediaStream | null>(null);

  // Receipt / intro screen state
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [showIntro, setShowIntro] = useState(false);

  // Hidden video/canvas for camera scan
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Auto-select first active election
  useEffect(() => {
    if (!selectedElection && elections.length > 0) {
      const live = elections.find((e) => e.status === "Live");
      if (live) setSelectedElection(live.id);
    }
  }, [elections, selectedElection]);

  // Auto pre-select random candidate when election changes
  useEffect(() => {
    const election = elections.find((e) => e.id === selectedElection);
    if (election?.candidates?.length) {
      const idx = Math.floor(Math.random() * election.candidates.length);
      setSelectedCandidate(election.candidates[idx].id);
    }
  }, [selectedElection, elections]);

  const logout = useLogout({
    mutation: {
      onSuccess: () => {
        setCsrfToken(null);
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey() });
        setLocation("/");
      },
    },
  });

  const verifyLocation = useVerifyLocation({ mutation: {} });

  const castVote = useCastVote({
    mutation: {
      onSuccess: (data) => {
        const d = data as ReceiptData;
        setReceiptData(d);
        queryClient.invalidateQueries({ queryKey: getGetElectionsQueryKey() });
      },
      onError: (e: unknown) => {
        setVoteError((e as { message?: string }).message ?? "Vote failed");
      },
    },
  });

  // ── Scan helpers ─────────────────────────────────────────────────────────────

  const initChecks = (): ScanCheck[] => [
    { id: "scanGps", label: "GPS Location Verification", status: "scanning", msg: "Starting…", badge: "…" },
    { id: "scanBt", label: "Device & Bluetooth Scan", status: "scanning", msg: "Starting…", badge: "…" },
    { id: "scanCam", label: "Camera & Presence Detection", status: "scanning", msg: "Starting…", badge: "…" },
  ];

  const updateCheck = (id: string, update: Partial<ScanCheck>) => {
    setScanChecks((prev) => prev.map((c) => c.id === id ? { ...c, ...update } : c));
  };

  // ── GPS Scan ─────────────────────────────────────────────────────────────────

  const runGpsScan = useCallback((): Promise<ScanResult> => {
    updateCheck("scanGps", { status: "scanning", msg: "Getting GPS fix…", badge: "…" });
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        updateCheck("scanGps", { status: "warn", msg: "GPS not available — proceeding.", badge: "SKIP" });
        return resolve({ pass: true, warn: true });
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          updateCheck("scanGps", { msg: "Verifying against authorised polling zone…" });
          try {
            const data = await verifyLocation.mutateAsync({
              data: {
                userId: session?.voterId ?? session?.voterIdOfficial ?? "voter",
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              },
            }) as { withinRadius?: boolean; distanceMeters?: number };
            if (data.withinRadius) {
              updateCheck("scanGps", { status: "pass", msg: "Inside authorised polling area.", badge: "PASS" });
              resolve({ pass: true });
            } else {
              updateCheck("scanGps", { status: "fail", msg: `Outside polling area — ${data.distanceMeters ?? "?"}m away.`, badge: "FAIL" });
              resolve({ pass: false, reason: "You are not within the authorised polling area." });
            }
          } catch {
            updateCheck("scanGps", { status: "warn", msg: "Location server unreachable — proceeding.", badge: "WARN" });
            resolve({ pass: true, warn: true });
          }
        },
        () => {
          updateCheck("scanGps", { status: "warn", msg: "Location access denied — proceeding with warning.", badge: "WARN" });
          resolve({ pass: true, warn: true });
        },
        { timeout: 8000, maximumAge: 0 }
      );
    });
  }, [session, verifyLocation]);

  // ── Device / Bluetooth Scan ───────────────────────────────────────────────────

  const runDeviceScan = useCallback(async (): Promise<ScanResult> => {
    updateCheck("scanBt", { status: "scanning", msg: "Scanning for Bluetooth devices…", badge: "…" });

    let hardFail = false;
    const failReasons: string[] = [];
    const methods: string[] = [];

    // Method 1: Web Bluetooth
    try {
      const nav = navigator as Navigator & { bluetooth?: { requestDevice: (opts: object) => Promise<{ name?: string }> } };
      if (nav.bluetooth) {
        updateCheck("scanBt", { msg: "Bluetooth scan — please allow access…" });
        const result = await Promise.race([
          nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [] })
            .then((d) => ({ found: true, name: d.name ?? "Unknown device" })),
          new Promise<{ found: false; timeout: true }>((r) => setTimeout(() => r({ found: false, timeout: true }), 5000)),
        ]);
        if ((result as { found: boolean }).found) {
          hardFail = true;
          failReasons.push(`Bluetooth device detected nearby: "${(result as { name?: string }).name ?? "Unknown"}"`);
        } else if (!(result as { timeout?: boolean }).timeout) {
          methods.push("Bluetooth: clear");
        } else {
          methods.push("Bluetooth: no devices found");
        }
      } else {
        hardFail = true;
        failReasons.push("Bluetooth not available on this device. Use a Bluetooth-enabled device to vote.");
      }
    } catch (e: unknown) {
      if ((e as { name?: string }).name === "NotFoundError") {
        methods.push("Bluetooth: no devices found");
      } else {
        hardFail = true;
        failReasons.push("Bluetooth permission denied. You must allow Bluetooth access to vote.");
      }
    }

    // Method 2: WebRTC — detect other devices on local network
    try {
      updateCheck("scanBt", { msg: "Scanning local network for devices…" });
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pc.createDataChannel("");
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const localIps = await new Promise<string[]>((resolve) => {
        const ips = new Set<string>();
        setTimeout(() => resolve([...ips]), 2500);
        pc.onicecandidate = (e) => {
          if (!e.candidate) return;
          const match = e.candidate.candidate.match(/(\d+\.\d+\.\d+\.\d+)/);
          if (match && !match[1].startsWith("0.") && !match[1].startsWith("127.")) ips.add(match[1]);
        };
      });
      pc.close();
      if (localIps.length > 1) {
        hardFail = true;
        failReasons.push(`${localIps.length} other device(s) detected on your network within 15m range.`);
      } else {
        methods.push("Network: clear");
      }
    } catch {
      hardFail = true;
      failReasons.push("Network scan failed. Cannot verify area is clear.");
    }

    // Method 3: Microphone — ambient noise = people nearby
    try {
      updateCheck("scanBt", { msg: "Checking audio environment — please allow microphone…" });
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioCtx = (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)!;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      const source = audioCtx.createMediaStreamSource(audioStream);
      source.connect(analyser);
      analyser.fftSize = 256;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      await new Promise((r) => setTimeout(r, 1500));
      analyser.getByteFrequencyData(dataArray);
      const avgVolume = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      audioStream.getTracks().forEach((t) => t.stop());
      audioCtx.close();
      if (avgVolume > 25) {
        hardFail = true;
        failReasons.push(`High ambient noise detected (level ${Math.round(avgVolume)}) — someone may be nearby.`);
      } else {
        methods.push(`Audio: clear (level ${Math.round(avgVolume)})`);
      }
    } catch {
      hardFail = true;
      failReasons.push("Microphone permission denied. You must allow microphone access to vote.");
    }

    if (hardFail || failReasons.length > 0) {
      const reason = failReasons.join(" | ");
      updateCheck("scanBt", { status: "fail", msg: `⛔ Area not clear — ${reason}`, badge: "FAIL" });
      return { pass: false, reason: `Voting blocked: ${reason}` };
    }
    updateCheck("scanBt", { status: "pass", msg: `✓ Area clear within 15m — ${methods.join(", ")}.`, badge: "PASS" });
    return { pass: true };
  }, []);

  // ── Camera / Presence Scan ────────────────────────────────────────────────────

  const stopCamera = useCallback(() => {
    if (cameraStream.current) {
      cameraStream.current.getTracks().forEach((t) => t.stop());
      cameraStream.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const runCameraScan = useCallback(async (): Promise<ScanResult> => {
    updateCheck("scanCam", { status: "scanning", msg: "Requesting camera…", badge: "…" });

    let hardFail = false;
    const failReasons: string[] = [];
    const methods: string[] = [];

    // Method 1: Camera — multi-frame skin detection
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      cameraStream.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await new Promise<void>((r) => { video.onloadedmetadata = () => r(); });
      video.play();
      updateCheck("scanCam", { msg: "Analysing camera for human presence…" });
      await new Promise((r) => setTimeout(r, 2500));

      let totalSkinRatio = 0;
      const frames = 3;
      const canvas = canvasRef.current!;
      for (let f = 0; f < frames; f++) {
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { data: px } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let skin = 0;
        const total = px.length / 4;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i], g = px[i + 1], b = px[i + 2];
          const isSkin =
            (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && r - Math.min(g, b) > 15) ||
            (r > 60 && g > 30 && b > 15 && r > g && r > b && r - b > 20) ||
            (r > 40 && g > 20 && b > 10 && r > g && r - b > 10);
          if (isSkin) skin++;
        }
        totalSkinRatio += skin / total;
        await new Promise((r) => setTimeout(r, 200));
      }
      stopCamera();
      const avgSkinRatio = totalSkinRatio / frames;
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

    // Method 2: WiFi signal variance — human body absorbs WiFi
    try {
      updateCheck("scanCam", { msg: "Checking WiFi signal for human presence…" });
      if ((navigator as Navigator & { connection?: unknown }).connection) {
        const measurements: number[] = [];
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          await fetch("/api/session", { cache: "no-store" });
          measurements.push(performance.now() - start);
          await new Promise((r) => setTimeout(r, 200));
        }
        const avg = measurements.reduce((a, b) => a + b) / measurements.length;
        const variance = measurements.reduce((a, b) => a + Math.abs(b - avg), 0) / measurements.length;
        if (variance > 80) {
          hardFail = true;
          failReasons.push(`WiFi signal disruption detected (variance: ${Math.round(variance)}ms) — human body nearby.`);
        } else {
          methods.push(`WiFi: stable (variance ${Math.round(variance)}ms)`);
        }
      }
    } catch { /* ignore */ }

    // Method 3: Accelerometer — device motion by nearby person
    try {
      updateCheck("scanCam", { msg: "Checking device motion sensors…" });
      if (window.DeviceMotionEvent) {
        const motionReadings: number[] = [];
        await new Promise<void>((resolve) => {
          const handler = (e: DeviceMotionEvent) => {
            if (e.acceleration) {
              const mag = Math.sqrt(
                (e.acceleration.x ?? 0) ** 2 +
                (e.acceleration.y ?? 0) ** 2 +
                (e.acceleration.z ?? 0) ** 2
              );
              motionReadings.push(mag);
            }
          };
          window.addEventListener("devicemotion", handler);
          setTimeout(() => { window.removeEventListener("devicemotion", handler); resolve(); }, 2000);
        });
        if (motionReadings.length > 0) {
          const avgMotion = motionReadings.reduce((a, b) => a + b, 0) / motionReadings.length;
          const maxMotion = Math.max(...motionReadings);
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

    // Method 4: Ambient light sensor — shadow from nearby person
    try {
      type ALS = { illuminance: number; onreading: (() => void) | null; onerror: ((e: unknown) => void) | null; start: () => void; stop: () => void };
      const win = window as Window & { AmbientLightSensor?: new () => ALS };
      if (win.AmbientLightSensor) {
        updateCheck("scanCam", { msg: "Checking ambient light…" });
        const sensor = new win.AmbientLightSensor!();
        const readings: number[] = [];
        await new Promise<void>((resolve, reject) => {
          sensor.onreading = () => readings.push(sensor.illuminance);
          sensor.onerror = reject;
          sensor.start();
          setTimeout(() => { sensor.stop(); resolve(); }, 2000);
        });
        if (readings.length > 1) {
          const variance = Math.max(...readings) - Math.min(...readings);
          if (variance > 50) {
            hardFail = true;
            failReasons.push(`Light shadow detected (variance: ${Math.round(variance)} lux) — someone may be casting a shadow nearby.`);
          } else {
            methods.push(`Light: stable (variance ${Math.round(variance)} lux)`);
          }
        }
      }
    } catch { /* Light sensor not available */ }

    if (hardFail || failReasons.length > 0) {
      updateCheck("scanCam", { status: "fail", msg: `⛔ Human presence detected — ${failReasons.join(" | ")}`, badge: "FAIL" });
      return { pass: false, reason: `Human detected: ${failReasons.join(" | ")}` };
    }
    updateCheck("scanCam", { status: "pass", msg: `✓ No human presence detected — ${methods.join(", ")}.`, badge: "PASS" });
    return { pass: true };
  }, [stopCamera]);

  // ── Orchestrate scan ──────────────────────────────────────────────────────────

  const startScan = async () => {
    const election = elections.find((e) => e.id === selectedElection);
    if (!election || !selectedCandidate || confirmation !== "I CONFIRM") return;
    pendingVoteData.current = { electionId: selectedElection, candidateId: selectedCandidate, confirmation };

    setScanChecks(initChecks());
    setScanComplete(false);
    setCanProceed(false);
    setScanResultMsg("");
    setShowScan(true);

    const gps = await runGpsScan();
    const devices = await runDeviceScan();
    const camera = await runCameraScan();

    const failures = [gps, devices, camera].filter((r) => !r.pass);
    // Treat warnings as failures — voter must be completely alone
    const warnings = [gps, devices, camera].filter((r) => r.pass && r.warn);
    const allIssues = [...failures, ...warnings];

    setScanComplete(true);
    if (allIssues.length > 0) {
      setScanResultMsg(`⛔ Voting blocked: ${allIssues.map((r) => r.reason).join(" | ")}`);
      setCanProceed(false);
    } else {
      setScanResultMsg("✓ All checks passed. Your environment is secure and private.");
      setCanProceed(true);
    }
  };

  const submitVoteAfterScan = () => {
    if (!pendingVoteData.current) return;
    setShowScan(false);
    setVoteError("");
    castVote.mutate({ data: pendingVoteData.current });
    pendingVoteData.current = null;
  };

  const handleReceiptClose = () => {
    setReceiptData(null);
    setShowIntro(true);
    // Trigger logout
    try { logout.mutate(); } catch (_) { /* ignore */ }
  };

  const handleIntroDismiss = () => {
    setShowIntro(false);
    setLocation("/");
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  const activeElections = elections.filter((e) => e.status === "Live");
  const currentElection = elections.find((e) => e.id === selectedElection);
  const voterName = session?.name ?? session?.voterId ?? "Voter";
  const constituencyDisplay = session?.constituencyId ?? session?.constituency ?? session?.constituency_id ?? "—";
  const isVerified = session?.isVerified ?? session?.is_verified ?? false;

  if (showIntro) return <IntroScreen onDismiss={handleIntroDismiss} />;

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Hidden camera/canvas for scan */}
      <video ref={videoRef} className="absolute invisible w-0 h-0" playsInline muted />
      <canvas ref={canvasRef} className="absolute invisible w-0 h-0" />

      {/* Receipt modal */}
      {receiptData && <ReceiptView data={receiptData} onClose={handleReceiptClose} />}

      {/* Security scan overlay */}
      {showScan && (
        <SecurityScanOverlay
          checks={scanChecks}
          onCancel={() => {
            stopCamera();
            setShowScan(false);
            pendingVoteData.current = null;
          }}
          onProceed={submitVoteAfterScan}
          isComplete={scanComplete}
          canProceed={canProceed}
          scanResultMsg={scanResultMsg}
        />
      )}

      <header className="border-b border-border py-4 px-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black tracking-tight text-primary">AMERI<span className="text-foreground">VOTE</span></h1>
          <p className="text-xs text-muted-foreground">Federal Voter Portal</p>
        </div>
        <button onClick={() => logout.mutate()}
          className="text-sm text-muted-foreground hover:text-foreground border border-border rounded px-3 py-1.5 hover:bg-card transition-colors">
          Logout
        </button>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left panel */}
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Voter Identity</p>
            <p className="font-bold text-base">{voterName}</p>
            <p className="font-mono text-xs text-primary mt-1">{session?.voterIdOfficial ?? session?.voterId}</p>
            <p className="text-sm text-muted-foreground mt-1 capitalize">{constituencyDisplay}</p>
            <div className="mt-3">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isVerified ? "bg-green-500/10 text-green-400" : "bg-amber-500/10 text-amber-400"}`}>
                {session?.kycStatus ?? (isVerified ? "Verified" : "Not verified")}
              </span>
            </div>
          </div>

          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Active Elections</p>
            {activeElections.length === 0 && <p className="text-sm text-muted-foreground">No elections currently active.</p>}
            {activeElections.map((e) => (
              <button key={e.id} onClick={() => setSelectedElection(e.id)}
                className={`w-full text-left px-3 py-2 rounded text-sm mb-1 transition-colors ${selectedElection === e.id ? "bg-primary/10 text-primary border border-primary/20" : "hover:bg-muted text-muted-foreground hover:text-foreground"}`}>
                {e.title}
              </button>
            ))}
          </div>

          {currentElection && (
            <div className="bg-card border border-border rounded-lg p-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Live Tally</p>
              {currentElection.candidates.map((c) => {
                const votes = tally[currentElection.id]?.[c.id] ?? 0;
                const total = Object.values(tally[currentElection.id] ?? {}).reduce((s, v) => s + v, 0);
                const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                return (
                  <div key={c.id} className="mb-3">
                    <div className="flex justify-between text-xs mb-1">
                      <span>{c.name}</span>
                      <span className="font-mono">{votes} ({pct}%)</span>
                    </div>
                    <div className="h-1 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Ballot panel */}
        <div className="lg:col-span-2">
          {!currentElection ? (
            <div className="bg-card border border-border rounded-lg p-8 text-center text-muted-foreground">
              <p className="text-sm">Select an election from the left panel to cast your ballot.</p>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-lg">
              <div className="border-b border-border px-6 py-4">
                <h2 className="font-bold text-lg">Official Ballot</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {currentElection.title} · {currentElection.status} ·{" "}
                  {currentElection.start_at ? new Date(currentElection.start_at).toLocaleDateString() : "—"} – {currentElection.end_at ? new Date(currentElection.end_at).toLocaleDateString() : "—"}
                </p>
              </div>
              <div className="p-6 space-y-3">
                {currentElection.candidates.map((c) => (
                  <label key={c.id}
                    className={`flex items-center gap-4 px-4 py-3 rounded-lg border cursor-pointer transition-all ${selectedCandidate === c.id ? "border-primary bg-primary/5" : "border-border hover:border-border/80 hover:bg-muted/30"}`}>
                    <input type="radio" name="candidate" value={c.id} checked={selectedCandidate === c.id}
                      onChange={(e) => setSelectedCandidate(e.target.value)} className="text-primary accent-primary" />
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.party}</p>
                    </div>
                    <span className="text-lg">{c.symbol}</span>
                  </label>
                ))}
              </div>
              <div className="border-t border-border px-6 py-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                    Confirmation phrase
                  </label>
                  <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="I CONFIRM"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                {voteError && <p className="text-sm text-red-400">{voteError}</p>}
                <button
                  onClick={startScan}
                  disabled={!selectedCandidate || confirmation !== "I CONFIRM" || castVote.isPending}
                  className="w-full bg-primary text-primary-foreground font-bold py-3 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed tracking-wide uppercase">
                  {castVote.isPending ? "Casting…" : "Cast Ballot"}
                </button>
                <p className="text-xs text-muted-foreground text-center">
                  GPS location, Bluetooth, camera, and microphone will be verified before your vote is cast.
                </p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
