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

function Stars({ count = 5, className = "" }: { count?: number; className?: string }) {
  return (
    <span className={`text-primary tracking-widest ${className}`} aria-hidden>
      {"★".repeat(count)}
    </span>
  );
}

function OfficialSeal() {
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="26" cy="26" r="24" fill="hsl(220,50%,9%)" stroke="hsl(0,76%,48%)" strokeWidth="2"/>
      <circle cx="26" cy="26" r="19" fill="none" stroke="hsl(0,76%,48%)" strokeWidth="0.75" strokeDasharray="3 2"/>
      {/* Eagle body */}
      <text x="26" y="32" textAnchor="middle" fontSize="22" fill="hsl(0,0%,100%)">🦅</text>
      {/* Stars ring */}
      {Array.from({ length: 13 }).map((_, i) => {
        const angle = (i * 360) / 13 - 90;
        const rad = (angle * Math.PI) / 180;
        const x = 26 + 21 * Math.cos(rad);
        const y = 26 + 21 * Math.sin(rad);
        return <text key={i} x={x} y={y + 2} textAnchor="middle" fontSize="5" fill="hsl(0,76%,48%)">★</text>;
      })}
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
        setRegSuccess("Registration complete. You may now sign in.");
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
    registerVoter.mutate({ data: { ...regForm, voter_id_official: regForm.voter_id_official.trim().toUpperCase() } });
  };

  const districts = [
    "California 12th District", "Texas 7th District", "New York 14th District",
    "Florida 10th District", "Illinois 5th District", "Pennsylvania 3rd District",
  ];

  function partyColor(party: string) {
    const p = party.toLowerCase();
    if (p.includes("democrat")) return "text-blue-400";
    if (p.includes("republican")) return "text-red-400";
    return "text-slate-400";
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">

      {/* ── Patriotic flag stripe ── */}
      <div className="flex h-1.5 w-full">
        {Array.from({ length: 13 }).map((_, i) => (
          <div key={i} className="flex-1" style={{ background: i % 2 === 0 ? "hsl(0,76%,48%)" : "hsl(0,0%,100%)" }} />
        ))}
      </div>

      {/* ── Header ── */}
      <header className="border-b border-border bg-background/95 backdrop-blur-sm py-4 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <OfficialSeal />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black tracking-tight text-primary">AMERI<span className="text-foreground">VOTE</span></h1>
                <Stars count={3} className="text-xs" />
              </div>
              <p className="text-xs text-muted-foreground tracking-widest uppercase">Federal Digital Voting System · Est. 2026</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1 text-xs text-muted-foreground border border-border rounded px-3 py-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-green-500 mr-1.5 animate-pulse" />
            Election Day Active
          </div>
        </div>
      </header>

      {/* ── Hero bar ── */}
      <div className="bg-primary/5 border-b border-primary/10 py-2 px-6">
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-4 text-xs text-muted-foreground tracking-widest uppercase">
          <Stars count={3} className="text-[10px]" />
          <span>United States of America</span>
          <span className="text-primary">·</span>
          <span>Federal Election Commission</span>
          <span className="text-primary">·</span>
          <span>Secure Digital Ballot System</span>
          <Stars count={3} className="text-[10px]" />
        </div>
      </div>

      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-10 grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">

        {/* ── Left panel ── */}
        <div className="space-y-8">
          <div>
            <p className="text-xs text-primary tracking-widest uppercase font-semibold mb-2"><Stars count={3} className="text-[10px] mr-1" />Official Notice</p>
            <h2 className="text-5xl font-black tracking-tight leading-none">
              <span className="text-primary">WE</span><br />
              <span className="text-foreground">THE</span><br />
              <span className="text-primary">PEOPLE</span><br />
              <span className="text-foreground">VOTE.</span>
            </h2>
            <p className="mt-5 text-muted-foreground max-w-sm leading-relaxed">
              America's secure federal digital voting platform — GPS-verified polling locations, zero-knowledge ballot privacy, and immutable audit trails published to the public observer log.
            </p>
          </div>

          {/* ── Live tally ── */}
          <div className="space-y-3">
            {elections.map((election) => {
              const candidates = election.candidates ?? [];
              const electionTally = tally[election.id] ?? {};
              const total = Object.values(electionTally).reduce((s, v) => s + v, 0);
              return (
                <div key={election.id} className="bg-card border border-border rounded-xl p-5">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <p className="font-black text-sm tracking-tight">{election.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {election.start_at ? new Date(election.start_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "—"}
                      </p>
                    </div>
                    <span className={`text-xs px-2.5 py-1 rounded-full font-bold tracking-wide ${election.status === "Live" ? "bg-green-500/10 text-green-400 border border-green-500/20" : "bg-muted text-muted-foreground"}`}>
                      {election.status === "Live" ? "● LIVE" : election.status}
                    </span>
                  </div>
                  {candidates.slice(0, 4).map((c) => {
                    const votes = electionTally[c.id] ?? 0;
                    const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                    const pColor = partyColor(c.party ?? "");
                    return (
                      <div key={c.id} className="mb-3">
                        <div className="flex justify-between items-center text-xs mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-sm text-foreground">{c.name}</span>
                            <span className={`${pColor} font-medium`}>({c.party})</span>
                          </div>
                          <span className="font-mono font-bold text-foreground">{votes} <span className="text-muted-foreground font-normal">({pct}%)</span></span>
                        </div>
                        <div className="h-2 bg-muted rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all duration-700 ${partyColor(c.party ?? "").includes("blue") ? "bg-blue-500" : partyColor(c.party ?? "").includes("red") ? "bg-red-500" : "bg-slate-400"}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted-foreground mt-3 font-medium">{total.toLocaleString()} votes cast</p>
                </div>
              );
            })}
            {elections.length === 0 && (
              <div className="bg-card border border-border rounded-xl p-5 text-sm text-muted-foreground text-center">
                No active elections.
              </div>
            )}
          </div>

          {/* ── Demo credentials ── */}
          <div className="bg-card/60 border border-border rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <Stars count={3} className="text-[10px]" />
              <p className="text-xs font-black uppercase tracking-widest text-foreground">Demo Credentials</p>
            </div>
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <p>Voter: <span className="font-mono text-primary">VTR-100001</span> / <span className="font-mono text-primary">Vote@100001</span> <span className="text-muted-foreground">— James Carter (CA-12)</span></p>
              <p>Voter: <span className="font-mono text-primary">VTR-100002</span> / <span className="font-mono text-primary">Vote@100002</span> <span className="text-muted-foreground">— Sarah Mitchell (TX-07)</span></p>
              <p>Admin: <span className="font-mono text-primary">director@amerivote.gov</span> / <span className="font-mono text-primary">Admin#Secure2026</span></p>
              <p className="pt-1 text-muted-foreground/70">OTP auto-fills in dev mode after clicking Send OTP.</p>
            </div>
          </div>
        </div>

        {/* ── Login card ── */}
        <div className="bg-card border-2 border-border rounded-xl shadow-2xl overflow-hidden">

          {/* Card header with flag accent */}
          <div className="flex h-1 w-full">
            <div className="flex-1 bg-primary" />
            <div className="flex-1 bg-white/20" />
            <div className="flex-1 bg-blue-600" />
          </div>

          <div className="px-8 pt-6 pb-3 border-b border-border text-center">
            <p className="text-[10px] tracking-[0.2em] uppercase text-muted-foreground font-medium">United States Federal Election Commission</p>
            <h3 className="text-lg font-black tracking-tight mt-1">Voter Authentication Portal</h3>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-border">
            {(["voter", "admin", "register"] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => { setTab(t); setError(""); }}
                className={`flex-1 py-3 text-xs font-black uppercase tracking-widest transition-colors ${tab === t ? "text-primary border-b-2 border-primary bg-primary/5" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t === "register" ? "Register" : t === "admin" ? "Official" : "Voter"}
              </button>
            ))}
          </div>

          <div className="p-6">
            {error && (
              <div className="mb-4 px-4 py-3 bg-destructive/10 border border-destructive/20 rounded-lg text-sm text-red-400 flex items-center gap-2">
                <span>⚠</span> {error}
              </div>
            )}
            {regSuccess && (
              <div className="mb-4 px-4 py-3 bg-green-500/10 border border-green-500/20 rounded-lg text-sm text-green-400 flex items-center gap-2">
                <span>✓</span> {regSuccess}
              </div>
            )}

            {tab === "voter" && (
              <form onSubmit={handleVoterLogin} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Voter Registration Number</label>
                  <input value={voterId} onChange={(e) => setVoterId(e.target.value)} placeholder="VTR-100001"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">PIN / Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <button type="submit" disabled={loginVoter.isPending}
                  className="w-full bg-primary text-white font-black py-3 rounded-lg text-sm hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-60 tracking-widest uppercase">
                  {loginVoter.isPending ? "Verifying Identity…" : "★ Access My Ballot ★"}
                </button>
                <p className="text-[10px] text-center text-muted-foreground leading-relaxed">
                  By proceeding you certify you are a registered U.S. citizen eligible to vote in this election.
                </p>
              </form>
            )}

            {tab === "admin" && (
              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Official Email Address</label>
                  <input value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="director@amerivote.gov"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Password</label>
                  <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="••••••••"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest">One-Time Passcode</label>
                    <button type="button" onClick={handleSendOtp} disabled={!adminEmail || requestOtp.isPending}
                      className="text-[10px] font-bold text-primary hover:text-primary/80 uppercase tracking-widest disabled:opacity-50">
                      {requestOtp.isPending ? "Sending…" : otpSent ? "Resend OTP" : "Send OTP"}
                    </button>
                  </div>
                  <input
                    value={otpSent && otpCode ? otpCode : adminOtp}
                    onChange={(e) => setAdminOtp(e.target.value)}
                    placeholder={otpSent ? "Code auto-filled in dev mode" : "Request OTP first"}
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-primary transition-colors" />
                  {otpCode && <p className="text-[10px] text-primary mt-1 font-mono">Dev OTP: {otpCode}</p>}
                </div>
                <button type="submit" disabled={loginAdmin.isPending}
                  className="w-full bg-primary text-white font-black py-3 rounded-lg text-sm hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-60 tracking-widest uppercase">
                  {loginAdmin.isPending ? "Authenticating…" : "Access Election Control"}
                </button>
              </form>
            )}

            {tab === "register" && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Official Voter ID Number</label>
                  <input value={regForm.voter_id_official} onChange={(e) => setRegForm({ ...regForm, voter_id_official: e.target.value })} placeholder="VTR-XXXXXX"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Full Legal Name</label>
                  <input value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="As per government-issued ID"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Email Address</label>
                  <input type="email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} placeholder="you@example.com"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Password</label>
                  <input type="password" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} placeholder="••••••••"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-muted-foreground mb-1.5 uppercase tracking-widest">Congressional District</label>
                  <select value={regForm.constituency_id} onChange={(e) => setRegForm({ ...regForm, constituency_id: e.target.value })}
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-primary transition-colors">
                    <option value="">Select your district…</option>
                    {districts.map((d) => <option key={d} value={d.toLowerCase().replace(/\s+/g, "-")}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest">Email Verification Code</label>
                    <button type="button" onClick={handleRegSendOtp} disabled={!regForm.email || requestRegOtp.isPending}
                      className="text-[10px] font-bold text-primary hover:text-primary/80 uppercase tracking-widest disabled:opacity-50">
                      {requestRegOtp.isPending ? "Sending…" : regOtpSent ? "Resend" : "Send Code"}
                    </button>
                  </div>
                  <input value={regForm.otp} onChange={(e) => setRegForm({ ...regForm, otp: e.target.value })} placeholder="6-digit verification code"
                    className="w-full bg-background border-2 border-input rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-primary transition-colors" />
                  {regOtpCode && <p className="text-[10px] text-primary mt-1 font-mono">Dev code: {regOtpCode}</p>}
                </div>
                <button type="submit" disabled={registerVoter.isPending}
                  className="w-full bg-primary text-white font-black py-3 rounded-lg text-sm hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-60 tracking-widest uppercase">
                  {registerVoter.isPending ? "Registering…" : "Submit Registration"}
                </button>
              </form>
            )}
          </div>

          <div className="px-6 pb-5 text-center">
            <div className="flex items-center justify-center gap-2 text-[10px] text-muted-foreground/60 tracking-widest uppercase">
              <Stars count={3} className="text-[8px]" />
              <span>Secured by 256-bit encryption</span>
              <Stars count={3} className="text-[8px]" />
            </div>
          </div>
        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border py-4 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[10px] text-muted-foreground/60">
          <div className="flex items-center gap-2">
            <Stars count={3} className="text-[8px]" />
            <span>AmeriVote Federal Digital Voting System · 2026</span>
          </div>
          <div className="flex items-center gap-4">
            <span>Privacy Act Compliant</span>
            <span>·</span>
            <span>NIST SP 800-63 Auth Standards</span>
            <span>·</span>
            <span>Zero-Knowledge Ballot Privacy</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
