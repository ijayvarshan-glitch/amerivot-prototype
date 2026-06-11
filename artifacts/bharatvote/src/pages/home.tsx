import { useState } from "react";
import {
  useLoginVoter,
  useLoginAdmin,
  useRequestOtp,
  useRegisterVoter,
  useGetElections,
  getGetSessionQueryKey,
  getGetElectionsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";

type Tab = "voter" | "admin" | "register";

function EagleSeal() {
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="21" cy="21" r="20" fill="hsl(0,76%,48%)" fillOpacity="0.12" stroke="hsl(0,76%,48%)" strokeWidth="1.5"/>
      <text x="21" y="27" textAnchor="middle" fontSize="20" fill="hsl(0,76%,48%)">★</text>
    </svg>
  );
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("voter");
  const [voterId, setVoterId] = useState("");
  const [password, setPassword] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminOtp, setAdminOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState("");
  const [regForm, setRegForm] = useState({ voter_id_official: "", name: "", email: "", password: "", constituency_id: "", otp: "" });
  const [regOtpSent, setRegOtpSent] = useState(false);
  const [regOtpCode, setRegOtpCode] = useState("");
  const [regSuccess, setRegSuccess] = useState("");
  const [_location, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const { data: electionsData } = useGetElections({ query: { queryKey: getGetElectionsQueryKey() } });
  const elections = electionsData?.elections ?? [];
  const tally = (electionsData?.tally ?? {}) as Record<string, Record<string, number>>;

  const loginVoter = useLoginVoter({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey() });
        setLocation("/voter");
      },
      onError: (e: unknown) => setError((e as { message?: string }).message ?? "Login failed"),
    },
  });

  const loginAdmin = useLoginAdmin({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey() });
        setLocation("/admin");
      },
      onError: (e: unknown) => setError((e as { message?: string }).message ?? "Login failed"),
    },
  });

  const requestOtp = useRequestOtp({
    mutation: {
      onSuccess: (data) => {
        const d = data as { devCode?: string };
        if (d?.devCode) setOtpCode(d.devCode);
        setOtpSent(true);
        setError("");
      },
      onError: (e: unknown) => setError((e as { message?: string }).message ?? "OTP request failed"),
    },
  });

  const requestRegOtp = useRequestOtp({
    mutation: {
      onSuccess: (data) => {
        const d = data as { devCode?: string };
        if (d?.devCode) setRegOtpCode(d.devCode);
        setRegOtpSent(true);
        setError("");
      },
      onError: (e: unknown) => setError((e as { message?: string }).message ?? "OTP request failed"),
    },
  });

  const registerVoter = useRegisterVoter({
    mutation: {
      onSuccess: () => {
        setRegSuccess("Registration successful. You may now log in.");
        setTab("voter");
        setError("");
      },
      onError: (e: unknown) => setError((e as { message?: string }).message ?? "Registration failed"),
    },
  });

  const handleVoterLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    loginVoter.mutate({ data: { voterId: voterId.trim().toUpperCase(), password } });
  };

  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    loginAdmin.mutate({ data: { email: adminEmail.trim().toLowerCase(), password: adminPassword, otp: adminOtp } });
  };

  const handleSendOtp = () => {
    setError("");
    requestOtp.mutate({ data: { purpose: "admin_login", email: adminEmail.trim().toLowerCase() } });
  };

  const handleRegSendOtp = () => {
    setError("");
    requestRegOtp.mutate({ data: { purpose: "voter_registration", recipient: regForm.email.trim().toLowerCase() } });
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    registerVoter.mutate({
      data: {
        ...regForm,
        voter_id_official: regForm.voter_id_official.trim().toUpperCase(),
      },
    });
  };

  const constituencies = ["California 12th District", "Texas 7th District", "New York 14th District", "Florida 10th District", "Illinois 5th District", "Pennsylvania 3rd District"];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border py-4 px-6">
        <div className="max-w-7xl mx-auto flex items-center gap-3">
          <EagleSeal />
          <div>
            <h1 className="text-2xl font-black tracking-tight text-primary">AMERI<span className="text-foreground">VOTE</span></h1>
            <p className="text-xs text-muted-foreground tracking-widest uppercase">Federal Digital Voting System</p>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
        <div className="space-y-8">
          <div>
            <h2 className="text-4xl font-extrabold tracking-tight leading-tight">Secure.<br />Transparent.<br />American.</h2>
            <p className="mt-4 text-muted-foreground max-w-sm">America's federal digital voting system with GPS-verified polling, zero-knowledge ballot secrecy, and immutable audit logs.</p>
          </div>

          <div className="space-y-3">
            {elections.map((election) => {
              const candidates = election.candidates ?? [];
              const electionTally = tally[election.id] ?? {};
              const total = Object.values(electionTally).reduce((s, v) => s + v, 0);
              return (
                <div key={election.id} className="bg-card border border-border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="font-semibold text-sm">{election.title}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${election.status === "Live" ? "bg-green-500/10 text-green-400 border border-green-500/20" : "bg-muted text-muted-foreground"}`}>
                      {election.status}
                    </span>
                  </div>
                  {candidates.slice(0, 3).map((c) => {
                    const votes = electionTally[c.id] ?? 0;
                    const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                    return (
                      <div key={c.id} className="mb-2">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-muted-foreground">{c.name} <span className="text-primary/60">({c.party})</span></span>
                          <span className="font-mono text-foreground">{votes} <span className="text-muted-foreground">({pct}%)</span></span>
                        </div>
                        <div className="h-1 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted-foreground mt-2">{total} total votes</p>
                </div>
              );
            })}
            {elections.length === 0 && (
              <div className="bg-card border border-border rounded-lg p-4 text-sm text-muted-foreground">
                No active elections at this time.
              </div>
            )}
          </div>

          <div className="bg-card/50 border border-border rounded-lg p-4 text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground text-sm mb-2">Demo credentials</p>
            <p>Voter: <span className="font-mono text-primary">VTR-100001</span> / <span className="font-mono text-primary">Vote@100001</span> — James Carter, CA-12</p>
            <p>Voter: <span className="font-mono text-primary">VTR-100002</span> / <span className="font-mono text-primary">Vote@100002</span> — Sarah Mitchell, TX-07</p>
            <p>Admin: <span className="font-mono text-primary">director@amerivote.gov</span> / <span className="font-mono text-primary">Admin#Secure2026</span></p>
            <p className="pt-1">OTP codes appear in the form after clicking Send OTP (dev mode).</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg shadow-lg">
          <div className="flex border-b border-border">
            {(["voter", "admin", "register"] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setError(""); }}
                className={`flex-1 py-3 text-sm font-medium capitalize transition-colors ${tab === t ? "text-primary border-b-2 border-primary" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t === "register" ? "Register" : t === "admin" ? "Admin" : "Voter"}
              </button>
            ))}
          </div>

          <div className="p-6">
            {error && (
              <div className="mb-4 px-3 py-2 bg-destructive/10 border border-destructive/20 rounded text-sm text-destructive">
                {error}
              </div>
            )}
            {regSuccess && (
              <div className="mb-4 px-3 py-2 bg-green-500/10 border border-green-500/20 rounded text-sm text-green-400">
                {regSuccess}
              </div>
            )}

            {tab === "voter" && (
              <form onSubmit={handleVoterLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Voter ID</label>
                  <input value={voterId} onChange={(e) => setVoterId(e.target.value)} placeholder="VTR-100001"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <button type="submit" disabled={loginVoter.isPending}
                  className="w-full bg-primary text-primary-foreground font-semibold py-2.5 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-60">
                  {loginVoter.isPending ? "Authenticating..." : "Access My Ballot"}
                </button>
              </form>
            )}

            {tab === "admin" && (
              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Admin Email</label>
                  <input value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="director@amerivote.gov"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Password</label>
                  <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="••••••••"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wide">OTP</label>
                    <button type="button" onClick={handleSendOtp} disabled={!adminEmail || requestOtp.isPending}
                      className="text-xs text-primary hover:text-primary/80 disabled:opacity-50">
                      {requestOtp.isPending ? "Sending..." : otpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                  </div>
                  <input
                    value={otpSent && otpCode ? otpCode : adminOtp}
                    onChange={(e) => setAdminOtp(e.target.value)}
                    placeholder={otpSent ? "Check dev console or use prefilled code" : "Request OTP first"}
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                  {otpCode && <p className="text-xs text-primary mt-1">Dev mode: OTP is <span className="font-mono">{otpCode}</span></p>}
                </div>
                <button type="submit" disabled={loginAdmin.isPending}
                  className="w-full bg-primary text-primary-foreground font-semibold py-2.5 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-60">
                  {loginAdmin.isPending ? "Authenticating..." : "Access Election Control"}
                </button>
              </form>
            )}

            {tab === "register" && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Official Voter ID</label>
                  <input value={regForm.voter_id_official} onChange={(e) => setRegForm({ ...regForm, voter_id_official: e.target.value })} placeholder="VTR-XXXXXX"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Full Name</label>
                  <input value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="As per government ID"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Email</label>
                  <input type="email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} placeholder="you@example.com"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Password</label>
                  <input type="password" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} placeholder="••••••••"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Congressional District</label>
                  <select value={regForm.constituency_id} onChange={(e) => setRegForm({ ...regForm, constituency_id: e.target.value })}
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="">Select district...</option>
                    {constituencies.map((c) => <option key={c} value={c.toLowerCase().replace(/\s+/g, "-")}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wide">Email OTP</label>
                    <button type="button" onClick={handleRegSendOtp} disabled={!regForm.email || requestRegOtp.isPending}
                      className="text-xs text-primary hover:text-primary/80 disabled:opacity-50">
                      {requestRegOtp.isPending ? "Sending..." : regOtpSent ? "Resend" : "Send OTP"}
                    </button>
                  </div>
                  <input value={regForm.otp} onChange={(e) => setRegForm({ ...regForm, otp: e.target.value })} placeholder="6-digit code"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-ring" />
                  {regOtpCode && <p className="text-xs text-primary mt-1">Dev mode: OTP is <span className="font-mono">{regOtpCode}</span></p>}
                </div>
                <button type="submit" disabled={registerVoter.isPending}
                  className="w-full bg-primary text-primary-foreground font-semibold py-2.5 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-60">
                  {registerVoter.isPending ? "Registering..." : "Register Voter"}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
