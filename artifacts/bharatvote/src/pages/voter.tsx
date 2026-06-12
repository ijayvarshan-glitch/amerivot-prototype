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

function IntroScreen({
  onDismiss,
  cameraStream,
  canvasRef,
  onStopCamera,
}: {
  onDismiss: () => void;
  cameraStream: MediaStream | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onStopCamera: () => void;
}) {
  const CIRCUMFERENCE = 163;
  const DURATION = 5;
  const [remaining, setRemaining] = useState(DURATION);
  const [intruder, setIntruder] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  // Attach stream to local video element for live preview
  useEffect(() => {
    if (localVideoRef.current && cameraStream) {
      localVideoRef.current.srcObject = cameraStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [cameraStream]);

  // Countdown timer
  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(timer);
          onStopCamera();
          onDismiss();
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [onDismiss, onStopCamera]);

  // Continuous intruder monitoring during countdown
  useEffect(() => {
    if (!cameraStream) return;
    const monitor = setInterval(() => {
      const video = localVideoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.videoWidth === 0) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data: px } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let skin = 0;
      const total = px.length / 4;
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2];
        if (
          (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && r - Math.min(g, b) > 15) ||
          (r > 60 && g > 30 && b > 15 && r > g && r > b && r - b > 20)
        ) skin++;
      }
      // > 45% skin = multiple people in frame after vote was cast
      setIntruder(skin / total > 0.45);
    }, 1200);
    return () => clearInterval(monitor);
  }, [cameraStream, canvasRef]);

  const offset = CIRCUMFERENCE * (1 - remaining / DURATION);
  const handleDismiss = () => { onStopCamera(); onDismiss(); };

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col items-center justify-center gap-5">
      {/* Live camera feed with monitoring overlay */}
      <div className="relative rounded-xl overflow-hidden border-2 border-green-500/40 bg-black">
        <video ref={localVideoRef} className="w-52 h-40 object-cover block" playsInline muted />
        {intruder ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-red-900/70 border-2 border-red-500">
            <span className="text-2xl mb-1">⚠</span>
            <p className="text-red-300 font-black text-xs tracking-widest uppercase">Intruder Detected</p>
            <p className="text-red-400 text-[10px] mt-1">Post-vote monitoring active</p>
          </div>
        ) : (
          <div className="absolute bottom-0 inset-x-0 bg-black/60 py-1 text-center">
            <span className="text-[9px] text-green-400 tracking-widest uppercase">● Live Monitoring</span>
          </div>
        )}
      </div>

      {/* Countdown ring */}
      <svg width="60" height="60" viewBox="0 0 60 60" className={intruder ? "text-red-400" : "text-green-400"}>
        <circle cx="30" cy="30" r="26" fill="none" stroke="hsl(0 0% 20%)" strokeWidth="4" />
        <circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" strokeWidth="4"
          strokeDasharray={`${CIRCUMFERENCE}`}
          strokeDashoffset={`${offset}`}
          strokeLinecap="round"
          style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dashoffset 1s linear" }}
        />
        <text x="30" y="36" textAnchor="middle" fill="currentColor" fontSize="18" fontWeight="bold">{remaining}</text>
      </svg>

      <div className="text-center space-y-2 max-w-xs">
        <p className={`font-bold text-xl ${intruder ? "text-red-400" : "text-green-400"}`}>
          {intruder ? "⚠ WARNING" : "Vote Recorded"}
        </p>
        {intruder && (
          <p className="text-red-300 text-sm font-semibold">Another person was detected after your vote was cast. This has been logged.</p>
        )}
        <p className="text-muted-foreground text-sm">Your ballot has been sealed and published to the federal observer log.</p>
        <p className="text-muted-foreground text-xs">Returning to home in {remaining}s…</p>
      </div>

      <button onClick={handleDismiss}
        className="text-sm text-muted-foreground hover:text-foreground border border-border rounded px-4 py-2 transition-colors">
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
  checks, onCancel, onProceed, onRetry, isComplete, canProceed, scanResultMsg, proceedLabel = "Begin Voting",
}: {
  checks: ScanCheck[];
  onCancel: () => void;
  onProceed: () => void;
  onRetry?: () => void;
  isComplete: boolean;
  canProceed: boolean;
  scanResultMsg: string;
  proceedLabel?: string;
}) {
  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border-2 border-border rounded-xl shadow-2xl w-full max-w-lg">
        {/* Header stripe */}
        <div className="flex h-1 rounded-t-xl overflow-hidden">
          <div className="flex-1 bg-primary" /><div className="flex-1 bg-white/20" /><div className="flex-1 bg-blue-600" />
        </div>
        <div className="border-b border-border px-6 py-4">
          <div className="flex items-center gap-2">
            <span className="text-primary text-lg">🛡</span>
            <div>
              <h2 className="font-black text-lg tracking-tight">Pre-Vote Security Scan</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Verifying your voting environment — this runs automatically on login and throughout your session</p>
            </div>
          </div>
        </div>
        <div className="p-6 space-y-4">
          {checks.map((check) => (
            <div key={check.id} className="flex items-start gap-3">
              <div className="mt-0.5 shrink-0"><ScanBadge badge={check.badge} status={check.status} /></div>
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
          {isComplete && !canProceed && onRetry && (
            <button onClick={onRetry}
              className="px-5 py-2 bg-muted text-foreground text-sm font-bold rounded hover:bg-muted/80 transition-colors tracking-wide uppercase">
              Retry Scan
            </button>
          )}
          {isComplete && canProceed && (
            <button onClick={onProceed}
              className="px-5 py-2 bg-primary text-primary-foreground text-sm font-bold rounded hover:bg-primary/90 transition-colors tracking-wide uppercase">
              ★ {proceedLabel} ★
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Voter ID Card ──────────────────────────────────────────────────────────────

function VoterIdCard({ name, voterId, district }: { name: string; voterId: string; district: string }) {
  const initials = name.split(" ").filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 2);
  const palette = ["#C0392B", "#1560BD", "#2C7A3F", "#6B3FA0", "#B8732E"];
  const bg = palette[(name.charCodeAt(0) + name.charCodeAt(name.length - 1)) % palette.length];
  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      {/* Card header stripe */}
      <div className="flex h-1">
        <div className="flex-1 bg-primary" />
        <div className="flex-1 bg-white/20" />
        <div className="flex-1 bg-blue-600" />
      </div>
      <div className="p-4">
        <p className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground font-bold mb-3">★ Voter Registration Photo</p>
        <div className="flex gap-3 items-stretch">
          {/* Photo placeholder */}
          <div className="shrink-0 flex flex-col items-center gap-1">
            <div
              className="w-14 h-18 rounded-sm flex items-center justify-center text-white font-black text-xl border border-white/10"
              style={{ background: bg, width: 56, height: 72 }}>
              {initials}
            </div>
            <p className="text-[8px] text-muted-foreground/60 text-center">PLACEHOLDER</p>
          </div>
          {/* Info */}
          <div className="flex-1 space-y-1.5">
            <div>
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest">Full Name</p>
              <p className="font-bold text-sm leading-tight">{name}</p>
            </div>
            <div>
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest">Voter ID</p>
              <p className="font-mono text-xs text-primary">{voterId}</p>
            </div>
            <div>
              <p className="text-[9px] text-muted-foreground uppercase tracking-widest">District</p>
              <p className="text-xs capitalize leading-tight">{district}</p>
            </div>
          </div>
        </div>
        <p className="text-[8px] text-muted-foreground/50 mt-2 italic">Biometric enrollment pending — placeholder photo on file</p>
      </div>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

function getPartyStyle(party: string) {
  const p = party.toLowerCase();
  if (p.includes("democrat")) {
    return {
      selected: "border-blue-500 bg-blue-500/10",
      hover: "border-blue-500/40",
      accent: "#1560BD",
      badge: "bg-blue-500/20 text-blue-300 border border-blue-500/30",
      partyText: "text-blue-400",
      selectedBadge: "bg-blue-500/20 text-blue-300",
    };
  }
  if (p.includes("republican")) {
    return {
      selected: "border-red-500 bg-red-500/10",
      hover: "border-red-500/40",
      accent: "#C0392B",
      badge: "bg-red-500/20 text-red-300 border border-red-500/30",
      partyText: "text-red-400",
      selectedBadge: "bg-red-500/20 text-red-300",
    };
  }
  return {
    selected: "border-slate-400 bg-slate-400/10",
    hover: "border-slate-400/40",
    accent: "#6B7280",
    badge: "bg-slate-500/20 text-slate-300 border border-slate-500/30",
    partyText: "text-slate-400",
    selectedBadge: "bg-slate-500/20 text-slate-300",
  };
}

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

  // Continuous monitoring refs/state
  const initialScanDone = useRef(false);
  const monitorIntervalRef = useRef<number | null>(null);
  const livePreviewRef = useRef<HTMLVideoElement>(null);
  const [scanPassed, setScanPassed] = useState(false);
  const [liveMonitor, setLiveMonitor] = useState<{ camera: "ok" | "warn" | "fail" | "pending"; audio: "ok" | "warn" | "fail" | "pending" }>({
    camera: "pending", audio: "pending",
  });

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

  // Auto-start security scan the moment voter session is confirmed
  useEffect(() => {
    const s = session as SessionData | undefined;
    if (s?.authenticated && !initialScanDone.current) {
      initialScanDone.current = true;
      void autoStartScan();
    }
  // autoStartScan is stable (defined below with useCallback)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(session as SessionData | undefined)?.authenticated]);

  // Attach camera stream to live preview panel once scan passes
  useEffect(() => {
    if (scanPassed && cameraStream.current && livePreviewRef.current) {
      livePreviewRef.current.srcObject = cameraStream.current;
      livePreviewRef.current.play().catch(() => {});
    }
  }, [scanPassed]);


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

  // ── Device / Bluetooth Scan ─────────────────────────────────────────────────
  // 5-method deep sweep: Bluetooth (paired+active) + WebHID + WebUSB + subnet probe + microphone

  const runDeviceScan = useCallback(async (): Promise<ScanResult> => {
    updateCheck("scanBt", { status: "scanning", msg: "Initialising device sweep…", badge: "…" });

    let hardFail = false;
    const failReasons: string[] = [];
    const methods: string[] = [];
    let totalFound = 0;

    // ── Method 1a: Bluetooth — silent check for already-paired devices (no prompt) ──
    try {
      type BT = {
        getDevices?: () => Promise<Array<{ name?: string }>>;
        requestDevice: (opts: object) => Promise<{ name?: string }>;
      };
      const bt = (navigator as Navigator & { bluetooth?: BT }).bluetooth;
      if (bt?.getDevices) {
        const paired = await bt.getDevices();
        if (paired.length > 0) {
          totalFound += paired.length;
          hardFail = true;
          failReasons.push(`${paired.length} paired Bluetooth device(s): ${paired.map((d) => d.name ?? "Unknown").join(", ")}`);
        } else {
          methods.push("BT-paired: clear");
        }
      }
    } catch { /* not supported */ }

    // ── Method 1b: Bluetooth — active proximity scan (shows device picker) ──────
    try {
      type BT2 = { requestDevice: (opts: object) => Promise<{ name?: string }> };
      const bt = (navigator as Navigator & { bluetooth?: BT2 }).bluetooth;
      if (bt) {
        updateCheck("scanBt", { msg: "Bluetooth active scan — please grant access…" });
        const result = await Promise.race([
          bt.requestDevice({ acceptAllDevices: true, optionalServices: [] })
            .then((d) => ({ found: true, name: d.name ?? "Unknown" })),
          new Promise<{ found: false; timeout: true }>((r) => setTimeout(() => r({ found: false, timeout: true }), 6000)),
        ]);
        if ((result as { found: boolean }).found) {
          totalFound++;
          hardFail = true;
          failReasons.push(`Active BT device in range: "${(result as { name?: string }).name}"`);
        } else if (!(result as { timeout?: boolean }).timeout) {
          methods.push("BT-active: clear");
        } else {
          methods.push("BT-active: timed out");
        }
      } else {
        hardFail = true;
        failReasons.push("Bluetooth unavailable. A Bluetooth-enabled device is required to vote.");
      }
    } catch (e: unknown) {
      const name = (e as { name?: string }).name;
      if (name === "NotFoundError") {
        methods.push("BT-active: no devices found");
      } else {
        hardFail = true;
        failReasons.push("Bluetooth permission denied. Must allow Bluetooth access to vote.");
      }
    }

    // ── Method 2: WebHID — enumerate connected HID peripherals ──────────────────
    try {
      type HID = { getDevices: () => Promise<Array<{ productName?: string }>> };
      const hid = (navigator as Navigator & { hid?: HID }).hid;
      if (hid) {
        updateCheck("scanBt", { msg: "Enumerating HID devices (keyboard, mouse, gamepad)…" });
        const hidDevices = await hid.getDevices();
        // >2 HID devices beyond expected keyboard+mouse = suspicious peripheral
        if (hidDevices.length > 2) {
          const extras = hidDevices.length - 2;
          totalFound += extras;
          hardFail = true;
          failReasons.push(`${hidDevices.length} HID devices found (${extras} unexpected): ${hidDevices.map((d) => d.productName ?? "HID Device").join(", ")}`);
        } else {
          methods.push(`HID: ${hidDevices.length} expected`);
        }
      }
    } catch { /* HID not supported */ }

    // ── Method 3: WebUSB — enumerate USB-connected devices ──────────────────────
    try {
      type USB = { getDevices: () => Promise<Array<{ productName?: string; manufacturerName?: string }>> };
      const usb = (navigator as Navigator & { usb?: USB }).usb;
      if (usb) {
        updateCheck("scanBt", { msg: "Scanning USB-connected devices…" });
        const usbDevices = await usb.getDevices();
        if (usbDevices.length > 0) {
          totalFound += usbDevices.length;
          hardFail = true;
          failReasons.push(`${usbDevices.length} USB device(s): ${usbDevices.map((d) => d.productName ?? d.manufacturerName ?? "USB Device").join(", ")}`);
        } else {
          methods.push("USB: clear");
        }
      }
    } catch { /* USB not supported */ }

    // ── Method 4: WebRTC + subnet probe — map every host on the local /24 ───────
    try {
      updateCheck("scanBt", { msg: "Probing local network — mapping all active hosts…" });

      // Step 4a: Collect local IPs via multiple STUN servers (4s gather window)
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:3478" },
          { urls: "stun:stun2.l.google.com:19302" },
          { urls: "stun:stun.cloudflare.com:3478" },
        ],
      });
      pc.createDataChannel("");
      await pc.setLocalDescription(await pc.createOffer());
      const localIps = await new Promise<string[]>((resolve) => {
        const ips = new Set<string>();
        setTimeout(() => resolve([...ips]), 4000);
        pc.onicecandidate = (e) => {
          if (!e.candidate) return;
          const m = e.candidate.candidate.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
          if (m && !m[1].startsWith("127.") && !m[1].startsWith("0.") && !m[1].startsWith("169.254.")) {
            ips.add(m[1]);
          }
        };
      });
      pc.close();

      if (localIps.length > 0) {
        const localIp = localIps[0];
        const subnet = localIp.split(".").slice(0, 3).join(".");
        updateCheck("scanBt", { msg: `Subnet scan ${subnet}.1–254 — checking all ${254} hosts…` });

        // Step 4b: Parallel Image() probe of full /24
        // Only onload = real HTTP server (device definitely exists & serving content)
        // onerror always = false to avoid false positives from browser/sandbox overhead
        const activeHosts = (
          await Promise.all(
            Array.from({ length: 254 }, (_, i) => {
              const ip = `${subnet}.${i + 1}`;
              if (ip === localIp) return Promise.resolve(false);
              return new Promise<boolean>((resolve) => {
                const timer = setTimeout(() => resolve(false), 600);
                const img = new Image();
                img.onload = () => { clearTimeout(timer); resolve(true); };
                img.onerror = () => { clearTimeout(timer); resolve(false); };
                img.src = `http://${ip}/favicon.ico?_=${Date.now()}`;
              });
            })
          )
        ).filter(Boolean).length;

        if (activeHosts > 0) {
          totalFound += activeHosts;
          hardFail = true;
          failReasons.push(`${activeHosts} active device(s) found on subnet ${subnet}.0/24 — voting area not clear.`);
        } else {
          methods.push(`Subnet ${subnet}.0/24: clear`);
        }
      } else {
        methods.push("Subnet scan: no local IP detected");
      }
    } catch {
      hardFail = true;
      failReasons.push("Network scan failed. Cannot verify the area is clear.");
    }

    // ── Method 5: Microphone — ambient noise = people nearby ────────────────────
    try {
      updateCheck("scanBt", { msg: "Checking audio environment — please allow microphone…" });
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioCtx = (window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)!;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      audioCtx.createMediaStreamSource(audioStream).connect(analyser);
      analyser.fftSize = 256;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      // Take two samples 750ms apart and average to avoid transient spikes
      await new Promise((r) => setTimeout(r, 750));
      analyser.getByteFrequencyData(dataArray);
      const sample1 = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      await new Promise((r) => setTimeout(r, 750));
      analyser.getByteFrequencyData(dataArray);
      const sample2 = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      const avgVolume = (sample1 + sample2) / 2;
      audioStream.getTracks().forEach((t) => t.stop());
      audioCtx.close();
      if (avgVolume > 22) {
        hardFail = true;
        failReasons.push(`Ambient noise level ${Math.round(avgVolume)} — someone may be nearby (threshold: 22).`);
      } else {
        methods.push(`Audio: clear (${Math.round(avgVolume)}/22)`);
      }
    } catch {
      hardFail = true;
      failReasons.push("Microphone permission denied. Must allow microphone access to vote.");
    }

    const summary = totalFound > 0 ? ` [${totalFound} total device(s) detected]` : "";
    if (hardFail || failReasons.length > 0) {
      const reason = failReasons.join(" | ");
      updateCheck("scanBt", { status: "fail", msg: `⛔ Area not clear${summary} — ${reason}`, badge: "FAIL" });
      return { pass: false, reason: `Voting blocked: ${reason}` };
    }
    updateCheck("scanBt", { status: "pass", msg: `✓ All device checks clear — ${methods.join(", ")}.`, badge: "PASS" });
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

  // Cleanup camera + monitor on page leave — placed after stopCamera declaration
  useEffect(() => {
    return () => {
      stopCamera();
      if (monitorIntervalRef.current !== null) window.clearInterval(monitorIntervalRef.current);
    };
  }, [stopCamera]);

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
      // Keep camera open on success — IntroScreen monitors during the 5s post-vote countdown
      const avgSkinRatio = totalSkinRatio / frames;
      const skinPct = Math.round(avgSkinRatio * 100);
      if (avgSkinRatio < 0.005) {
        // No face detected — voter must be visible and facing camera
        stopCamera();
        hardFail = true;
        failReasons.push(`No voter detected in camera (${skinPct}%) — face the camera directly and ensure good lighting.`);
      } else if (avgSkinRatio > 0.45) {
        // Multiple people detected
        stopCamera();
        hardFail = true;
        failReasons.push(`Multiple people detected in camera (${skinPct}% skin) — you must vote alone in a private space.`);
      } else {
        // Exactly one voter present — keep stream open for IntroScreen countdown monitoring
        methods.push(`Camera: voter confirmed (${skinPct}%, single person detected)`);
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

  // ── Continuous background monitor (runs once scan passes) ────────────────────

  const startContinuousMonitoring = useCallback(() => {
    if (monitorIntervalRef.current !== null) return; // already running
    monitorIntervalRef.current = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.videoWidth === 0) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data: px } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let skin = 0;
      const total = px.length / 4;
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2];
        if (
          (r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && r - Math.min(g, b) > 15) ||
          (r > 60 && g > 30 && b > 15 && r > g && r > b && r - b > 20)
        ) skin++;
      }
      const ratio = skin / total;
      setLiveMonitor((prev) => ({
        ...prev,
        camera: ratio < 0.005 ? "warn" : ratio > 0.45 ? "fail" : "ok",
      }));
    }, 2000);
  }, [videoRef, canvasRef]);

  // ── Auto-start scan on page load (no user click needed) ───────────────────────

  const autoStartScan = useCallback(async () => {
    setScanChecks(initChecks());
    setScanComplete(false);
    setCanProceed(false);
    setScanResultMsg("");
    setScanPassed(false);
    setShowScan(true);

    const gps = await runGpsScan();
    const devices = await runDeviceScan();
    const camera = await runCameraScan();

    const failures = [gps, devices, camera].filter((r) => !r.pass);
    const warnings = [gps, devices, camera].filter((r) => r.pass && r.warn);
    const allIssues = [...failures, ...warnings];

    setScanComplete(true);
    if (allIssues.length > 0) {
      setScanResultMsg(`⛔ Environment check failed: ${allIssues.map((r) => r.reason).join(" | ")}`);
      setCanProceed(false);
      setScanPassed(false);
    } else {
      setScanResultMsg("✓ Environment verified. Camera monitoring will continue throughout your session.");
      setCanProceed(true);
      setScanPassed(true);
      startContinuousMonitoring();
    }
  }, [runGpsScan, runDeviceScan, runCameraScan, startContinuousMonitoring]);

  // ── Cast ballot directly (scan already passed + live status checked) ──────────

  const handleCastBallot = () => {
    if (!selectedCandidate || confirmation !== "I CONFIRM" || !scanPassed) return;
    if (liveMonitor.camera === "fail") {
      setVoteError("⛔ Another person detected by camera. You must be alone to cast your ballot.");
      return;
    }
    if (liveMonitor.camera === "warn") {
      setVoteError("⚠ No voter detected in camera. Face the camera to proceed.");
      return;
    }
    setVoteError("");
    castVote.mutate({ data: { electionId: selectedElection, candidateId: selectedCandidate, confirmation } });
  };

  const handleReceiptClose = () => {
    setReceiptData(null);
    setShowIntro(true);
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

  if (showIntro) return (
    <IntroScreen
      onDismiss={handleIntroDismiss}
      cameraStream={cameraStream.current}
      canvasRef={canvasRef}
      onStopCamera={stopCamera}
    />
  );

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Hidden camera/canvas for scan */}
      <video ref={videoRef} className="absolute invisible w-0 h-0" playsInline muted />
      <canvas ref={canvasRef} className="absolute invisible w-0 h-0" />

      {/* Receipt modal */}
      {receiptData && <ReceiptView data={receiptData} onClose={handleReceiptClose} />}

      {/* Security scan overlay — auto-shown on login, also retryable */}
      {showScan && (
        <SecurityScanOverlay
          checks={scanChecks}
          onCancel={() => {
            stopCamera();
            setShowScan(false);
            initialScanDone.current = false; // allow retry on next login
          }}
          onProceed={() => setShowScan(false)}
          onRetry={() => {
            initialScanDone.current = false;
            stopCamera();
            if (monitorIntervalRef.current !== null) { window.clearInterval(monitorIntervalRef.current); monitorIntervalRef.current = null; }
            setScanPassed(false);
            void autoStartScan();
          }}
          isComplete={scanComplete}
          canProceed={canProceed}
          scanResultMsg={scanResultMsg}
          proceedLabel="Begin Voting"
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
          <VoterIdCard
            name={voterName}
            voterId={session?.voterIdOfficial ?? session?.voterId ?? "—"}
            district={constituencyDisplay}
          />

          {/* Live camera monitor panel */}
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="flex h-0.5">
              <div className="flex-1 bg-primary" /><div className="flex-1 bg-white/10" /><div className="flex-1 bg-blue-600" />
            </div>
            <div className="px-3 pt-3 pb-1 flex items-center justify-between">
              <p className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground font-bold">● Live Security Monitor</p>
              {scanPassed && (
                <span className="text-[9px] text-green-400 font-bold">ACTIVE</span>
              )}
            </div>
            {scanPassed ? (
              <>
                <video ref={livePreviewRef} className="w-full aspect-video object-cover bg-black" playsInline muted />
                <div className="px-3 py-2 space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Camera</span>
                    <span className={liveMonitor.camera === "ok" ? "text-green-400 font-bold" : liveMonitor.camera === "warn" ? "text-amber-400 font-bold" : liveMonitor.camera === "fail" ? "text-red-400 font-bold animate-pulse" : "text-muted-foreground"}>
                      {liveMonitor.camera === "ok" ? "✓ Voter confirmed" : liveMonitor.camera === "warn" ? "⚠ No voter detected" : liveMonitor.camera === "fail" ? "⛔ INTRUDER DETECTED" : "Initialising…"}
                    </span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-muted-foreground">Environment</span>
                    <span className="text-green-400 font-bold">✓ Cleared</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="px-3 py-4 text-center">
                <p className="text-[10px] text-muted-foreground animate-pulse">Security scan in progress…</p>
              </div>
            )}
          </div>

          <div className="bg-card border border-border rounded-lg p-3">
            <p className="text-[9px] text-muted-foreground uppercase tracking-wide mb-1.5">Voter Status</p>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isVerified ? "bg-green-500/10 text-green-400" : "bg-amber-500/10 text-amber-400"}`}>
              {session?.kycStatus ?? (isVerified ? "Verified" : "Not verified")}
            </span>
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
                {currentElection.candidates.map((c) => {
                  const partyStyle = getPartyStyle(c.party ?? "");
                  const isSelected = selectedCandidate === c.id;
                  return (
                    <label key={c.id}
                      className={`flex items-center gap-4 px-4 py-3 rounded-lg border-2 cursor-pointer transition-all ${isSelected ? `${partyStyle.selected}` : `border-border hover:${partyStyle.hover} hover:bg-muted/20`}`}>
                      <input type="radio" name="candidate" value={c.id} checked={isSelected}
                        onChange={(e) => setSelectedCandidate(e.target.value)}
                        style={{ accentColor: partyStyle.accent }} />
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${partyStyle.badge}`}>
                        {c.symbol}
                      </div>
                      <div className="flex-1">
                        <p className="font-bold text-sm">{c.name}</p>
                        <p className={`text-xs font-medium ${partyStyle.partyText}`}>{c.party}</p>
                      </div>
                      {isSelected && <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${partyStyle.selectedBadge}`}>SELECTED</span>}
                    </label>
                  );
                })}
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
                {/* Live security status row */}
                <div className="flex items-center justify-between text-[10px] bg-background rounded px-3 py-2 border border-border">
                  <span className="text-muted-foreground uppercase tracking-widest font-bold">Security Monitor</span>
                  <div className="flex items-center gap-3">
                    <span className={`flex items-center gap-1 ${liveMonitor.camera === "ok" ? "text-green-400" : liveMonitor.camera === "warn" ? "text-amber-400" : liveMonitor.camera === "fail" ? "text-red-400" : "text-muted-foreground"}`}>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-current" />
                      {liveMonitor.camera === "ok" ? "Voter ✓" : liveMonitor.camera === "warn" ? "No face" : liveMonitor.camera === "fail" ? "Intruder!" : "Camera…"}
                    </span>
                    <span className={`flex items-center gap-1 ${scanPassed ? "text-green-400" : "text-muted-foreground"}`}>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-current" />
                      {scanPassed ? "Env ✓" : "Scanning"}
                    </span>
                  </div>
                </div>
                <button
                  onClick={handleCastBallot}
                  disabled={!selectedCandidate || confirmation !== "I CONFIRM" || castVote.isPending || !scanPassed}
                  className="w-full bg-primary text-primary-foreground font-black py-3 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed tracking-widest uppercase">
                  {castVote.isPending ? "Casting Ballot…" : !scanPassed ? "⏳ Awaiting Security Clearance" : "★ Cast Ballot ★"}
                </button>
                <p className="text-[10px] text-muted-foreground text-center">
                  Security scan active from login through vote · Camera monitored continuously
                </p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
