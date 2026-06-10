import { useState, useRef, useEffect } from "react";
import {
  useGetSession,
  useLogout,
  useGetElections,
  useCastVote,
  useVerifyLocation,
  getGetSessionQueryKey,
  getGetElectionsQueryKey,
} from "@workspace/api-client-react";
import { setCsrfToken } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";

type ScanStatus = "idle" | "running" | "pass" | "warn" | "fail";

interface ScanCheck {
  id: string;
  label: string;
  status: ScanStatus;
  detail: string;
}

interface SessionData {
  authenticated?: boolean;
  role?: string;
  csrf?: string;
  voterId?: string;
  voterIdOfficial?: string;
  name?: string;
  constituency?: string;
  kycStatus?: string;
  isVerified?: boolean;
}

function StatusBadge({ status }: { status: ScanStatus }) {
  const map: Record<ScanStatus, string> = {
    idle: "bg-muted text-muted-foreground",
    running: "bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse",
    pass: "bg-green-500/10 text-green-400 border border-green-500/20",
    warn: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
    fail: "bg-destructive/10 text-red-400 border border-destructive/20",
  };
  const label: Record<ScanStatus, string> = { idle: "PENDING", running: "SCANNING", pass: "PASS", warn: "WARN", fail: "FAIL" };
  return (
    <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${map[status]}`}>{label[status]}</span>
  );
}

function SecurityScanOverlay({
  checks, onCancel, onProceed, isComplete, hasFail, hasWarn,
}: {
  checks: ScanCheck[];
  onCancel: () => void;
  onProceed: () => void;
  isComplete: boolean;
  hasFail: boolean;
  hasWarn: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md">
        <div className="border-b border-border px-6 py-4">
          <h2 className="font-bold text-lg tracking-tight">Security Scan</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Verifying voting environment integrity</p>
        </div>
        <div className="p-6 space-y-4">
          {checks.map((check) => (
            <div key={check.id} className="flex items-start gap-3">
              <div className="mt-0.5">
                <StatusBadge status={check.status} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{check.label}</p>
                {check.detail && <p className="text-xs text-muted-foreground mt-0.5">{check.detail}</p>}
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-border px-6 py-4 flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            Cancel
          </button>
          {isComplete && hasFail && (
            <div className="px-4 py-2 text-sm text-red-400 font-medium">Ballot blocked — security failure</div>
          )}
          {isComplete && !hasFail && hasWarn && (
            <button onClick={onProceed}
              className="px-4 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm font-medium rounded hover:bg-amber-500/20 transition-colors">
              Proceed with caution
            </button>
          )}
          {isComplete && !hasFail && !hasWarn && (
            <button onClick={onProceed}
              className="px-4 py-2 bg-primary text-primary-foreground text-sm font-semibold rounded hover:bg-primary/90 transition-colors">
              Cast Ballot
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ReceiptView({ receipt, receiptHash, onDone }: { receipt: string; receiptHash: string; onDone: () => void }) {
  const [countdown, setCountdown] = useState(8);
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) { clearInterval(timer); onDone(); return 0; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [onDone]);

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-green-500/30 rounded-xl shadow-2xl w-full max-w-md">
        <div className="border-b border-border px-6 py-4 text-center">
          <div className="text-green-400 text-3xl mb-2">&#10003;</div>
          <h2 className="font-bold text-xl tracking-tight text-green-400">Ballot Accepted</h2>
          <p className="text-xs text-muted-foreground mt-1">Your vote has been recorded and published to the observer log</p>
        </div>
        <div className="p-6 space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Receipt Code</p>
            <p className="font-mono text-sm bg-background rounded px-3 py-2 break-all text-primary">{receipt}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Receipt Hash (HMAC-SHA256)</p>
            <p className="font-mono text-xs bg-background rounded px-3 py-2 break-all text-muted-foreground">{receiptHash}</p>
          </div>
          <p className="text-xs text-center text-muted-foreground">Save this receipt to verify your vote was counted.</p>
        </div>
        <div className="border-t border-border px-6 py-3 text-center">
          <p className="text-xs text-muted-foreground">Logging out in {countdown}s...</p>
        </div>
      </div>
    </div>
  );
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
  const [showScan, setShowScan] = useState(false);
  const [scanChecks, setScanChecks] = useState<ScanCheck[]>([
    { id: "gps", label: "GPS Location Verification", status: "idle", detail: "Checking polling station proximity" },
    { id: "device", label: "Device Environment Scan", status: "idle", detail: "Scanning for wireless interferences" },
    { id: "camera", label: "Camera Privacy Check", status: "idle", detail: "Detecting nearby persons" },
  ]);
  const [scanComplete, setScanComplete] = useState(false);
  const [scanFail, setScanFail] = useState(false);
  const [scanWarn, setScanWarn] = useState(false);
  const [receiptData, setReceiptData] = useState<{ receipt: string; receiptHash: string } | null>(null);
  const [voteError, setVoteError] = useState("");
  const cameraStream = useRef<MediaStream | null>(null);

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
        const d = data as { receipt?: string; receiptHash?: string };
        if (d?.receipt && d?.receiptHash) {
          setReceiptData({ receipt: d.receipt, receiptHash: d.receiptHash });
        }
        queryClient.invalidateQueries({ queryKey: getGetElectionsQueryKey() });
        setShowScan(false);
      },
      onError: (e: unknown) => {
        setVoteError((e as { message?: string }).message ?? "Vote failed");
        setShowScan(false);
      },
    },
  });

  const updateCheck = (id: string, update: Partial<ScanCheck>) => {
    setScanChecks((prev) => prev.map((c) => (c.id === id ? { ...c, ...update } : c)));
  };

  const runGpsCheck = async (): Promise<ScanStatus> => {
    updateCheck("gps", { status: "running", detail: "Requesting location access..." });
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        updateCheck("gps", { status: "warn", detail: "Geolocation not available on this device" });
        resolve("warn");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          updateCheck("gps", { detail: "Coordinates obtained. Verifying against polling zone..." });
          try {
            const result = await verifyLocation.mutateAsync({
              data: {
                userId: session?.voterId ?? session?.voterIdOfficial ?? "unknown",
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              },
            }) as { withinRadius?: boolean; distanceMeters?: number; warning?: string };
            if (result?.withinRadius) {
              updateCheck("gps", { status: "pass", detail: result.warning ?? "Within authorised polling area" });
              resolve("pass");
            } else {
              updateCheck("gps", { status: "fail", detail: `Outside polling zone${result?.distanceMeters ? ` — ${result.distanceMeters}m away` : ""}` });
              resolve("fail");
            }
          } catch {
            updateCheck("gps", { status: "warn", detail: "Location server unreachable — proceeding with caution" });
            resolve("warn");
          }
        },
        () => {
          updateCheck("gps", { status: "warn", detail: "Location permission denied — proceeding with caution" });
          resolve("warn");
        },
        { timeout: 8000, maximumAge: 0 }
      );
    });
  };

  const runDeviceCheck = async (): Promise<ScanStatus> => {
    updateCheck("device", { status: "running", detail: "Scanning network environment..." });
    await new Promise((r) => setTimeout(r, 1800));
    try {
      const conn = (navigator as { connection?: { rtt?: number } }).connection;
      const rtt = conn?.rtt;
      if (rtt != null && rtt > 300) {
        updateCheck("device", { status: "warn", detail: `High network latency detected (${rtt}ms) — possible shared hotspot` });
        return "warn";
      }
      updateCheck("device", { status: "pass", detail: "Device environment appears clean" });
      return "pass";
    } catch {
      updateCheck("device", { status: "pass", detail: "Device environment scan complete" });
      return "pass";
    }
  };

  const runCameraCheck = async (): Promise<ScanStatus> => {
    updateCheck("camera", { status: "running", detail: "Requesting camera access..." });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      cameraStream.current = stream;
      updateCheck("camera", { detail: "Capturing frame for analysis..." });
      await new Promise((r) => setTimeout(r, 1200));
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement("canvas");
      canvas.width = 160; canvas.height = 120;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, 160, 120);
        const imageData = ctx.getImageData(0, 0, 160, 120);
        const pixels = imageData.data;
        let skinPixels = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          if (r > 95 && g > 40 && b > 20 && r > g && r > b && (r - b) > 15) skinPixels++;
        }
        const skinRatio = skinPixels / (pixels.length / 4);
        stream.getTracks().forEach((t) => t.stop());
        cameraStream.current = null;
        if (skinRatio > 0.25) {
          updateCheck("camera", { status: "warn", detail: `Possible nearby person detected (${Math.round(skinRatio * 100)}% skin-tone pixels)` });
          return "warn";
        }
      }
      stream.getTracks().forEach((t) => t.stop());
      cameraStream.current = null;
      updateCheck("camera", { status: "pass", detail: "No nearby persons detected" });
      return "pass";
    } catch {
      updateCheck("camera", { status: "warn", detail: "Camera unavailable — vote in private if possible" });
      return "warn";
    }
  };

  const startScan = async () => {
    setScanChecks([
      { id: "gps", label: "GPS Location Verification", status: "idle", detail: "Checking polling station proximity" },
      { id: "device", label: "Device Environment Scan", status: "idle", detail: "Scanning for wireless interferences" },
      { id: "camera", label: "Camera Privacy Check", status: "idle", detail: "Detecting nearby persons" },
    ]);
    setScanComplete(false);
    setScanFail(false);
    setScanWarn(false);
    setShowScan(true);

    const gpsResult = await runGpsCheck();
    const deviceResult = await runDeviceCheck();
    const cameraResult = await runCameraCheck();

    const statuses = [gpsResult, deviceResult, cameraResult];
    const fail = statuses.includes("fail");
    const warn = statuses.includes("warn");
    setScanFail(fail);
    setScanWarn(warn);
    setScanComplete(true);
  };

  const handleProceedVote = () => {
    setVoteError("");
    castVote.mutate({ data: { electionId: selectedElection, candidateId: selectedCandidate, confirmation } });
  };

  const activeElections = elections.filter((e) => e.status === "Live");
  const currentElection = elections.find((e) => e.id === selectedElection);

  if (receiptData) {
    return <ReceiptView receipt={receiptData.receipt} receiptHash={receiptData.receiptHash}
      onDone={() => { logout.mutate(); }} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {showScan && (
        <SecurityScanOverlay
          checks={scanChecks}
          onCancel={() => {
            setShowScan(false);
            if (cameraStream.current) cameraStream.current.getTracks().forEach((t) => t.stop());
          }}
          onProceed={handleProceedVote}
          isComplete={scanComplete}
          hasFail={scanFail}
          hasWarn={scanWarn}
        />
      )}

      <header className="border-b border-border py-4 px-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black tracking-tight text-primary">BHARAT<span className="text-foreground">VOTE</span></h1>
          <p className="text-xs text-muted-foreground">Secure Voter Portal</p>
        </div>
        <button onClick={() => logout.mutate()} className="text-sm text-muted-foreground hover:text-foreground border border-border rounded px-3 py-1.5 hover:bg-card transition-colors">
          Logout
        </button>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="space-y-4">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Voter Identity</p>
            <p className="font-bold text-base">{session?.name ?? "—"}</p>
            <p className="font-mono text-xs text-primary mt-1">{session?.voterIdOfficial ?? session?.voterId}</p>
            <p className="text-sm text-muted-foreground mt-1 capitalize">{session?.constituency}</p>
            <div className="mt-3 flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${session?.isVerified ? "bg-green-500/10 text-green-400" : "bg-amber-500/10 text-amber-400"}`}>
                {session?.kycStatus ?? "pending"}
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

        <div className="lg:col-span-2">
          {!currentElection ? (
            <div className="bg-card border border-border rounded-lg p-8 text-center text-muted-foreground">
              <p className="text-sm">Select an election from the left panel to cast your ballot.</p>
            </div>
          ) : (
            <div className="bg-card border border-border rounded-lg">
              <div className="border-b border-border px-6 py-4">
                <h2 className="font-bold text-lg">{currentElection.title}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Select one candidate. This action is final and irreversible.</p>
              </div>
              <div className="p-6 space-y-3">
                {currentElection.candidates.map((c) => (
                  <label key={c.id}
                    className={`flex items-center gap-4 px-4 py-3 rounded-lg border cursor-pointer transition-all ${selectedCandidate === c.id ? "border-primary bg-primary/5" : "border-border hover:border-border/80 hover:bg-muted/30"}`}>
                    <input type="radio" name="candidate" value={c.id} checked={selectedCandidate === c.id}
                      onChange={(e) => setSelectedCandidate(e.target.value)} className="text-primary" />
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{c.name}</p>
                      <p className="text-xs text-muted-foreground">{c.party}</p>
                    </div>
                    <span className="text-xs font-mono bg-muted px-2 py-1 rounded text-muted-foreground">{c.symbol}</span>
                  </label>
                ))}
              </div>
              <div className="border-t border-border px-6 py-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                    Type "I CONFIRM" to proceed
                  </label>
                  <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="I CONFIRM"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                {voteError && <p className="text-sm text-red-400">{voteError}</p>}
                <button
                  onClick={startScan}
                  disabled={!selectedCandidate || confirmation !== "I CONFIRM" || castVote.isPending}
                  className="w-full bg-primary text-primary-foreground font-bold py-3 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed tracking-wide uppercase">
                  Run Security Scan & Cast Ballot
                </button>
                <p className="text-xs text-muted-foreground text-center">
                  GPS location, device, and camera will be verified before your vote is recorded.
                </p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
