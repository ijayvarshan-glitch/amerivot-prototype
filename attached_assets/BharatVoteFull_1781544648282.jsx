import { useState, useEffect, useRef } from "react";

const CANDIDATES = [
  { id: "c1", name: "Aarav Sharma",  party: "Bharatiya Janata Party",   symbol: "🪷" },
  { id: "c2", name: "Priya Nair",    party: "Indian National Congress",  symbol: "✋" },
  { id: "c3", name: "Rohan Mehta",   party: "Aam Aadmi Party",           symbol: "🧹" },
  { id: "c4", name: "Kavya Reddy",   party: "Telangana Rashtra Samithi", symbol: "🚗" },
];
const NAMES = ["Meera Sharma","Arjun Patel","Isha Iyer","Vikram Singh","Pooja Verma","Devansh Joshi","Sneha Gupta","Rahul Das"];
const AREAS = ["Delhi Central","Mumbai North","Bengaluru South","Chennai East"];
const C = { navy:"#0a2240", navy2:"#0d2d52", red:"#b22234", gold:"#c8a951", muted:"#8fa3b8" };

export default function App() {
  const [screen, setScreen]     = useState("login");
  const [voter, setVoter]       = useState(null);
  const [uid, setUid]           = useState("");
  const [pw, setPw]             = useState("");
  const [sel, setSel]           = useState(0);
  const [confirm, setConfirm]   = useState("");
  const [tally, setTally]       = useState({ c1:14, c2:9, c3:6, c4:11 });
  const [cd, setCd]             = useState(5);
  const [receipt, setReceipt]   = useState(null);

  // Fingerprint states
  const [fpPhase, setFpPhase]       = useState("waiting");  // waiting | pressing | scanning | success | failed
  const [fpProgress, setFpProgress] = useState(0);
  const [fpPulse, setFpPulse]       = useState(false);
  const [fpRipples, setFpRipples]   = useState([]);
  const fpHoldRef = useRef(null);
  const fpProgressRef = useRef(null);

  // Scan states
  const [scanStep, setScanStep] = useState(0);
  const [scanDone, setScanDone] = useState(false);

  const chartRef = useRef(null);

  useEffect(() => { if (voter) setSel(Math.floor(Math.random() * CANDIDATES.length)); }, [voter]);

  useEffect(() => {
    if (screen !== "intro") return;
    setCd(5);
    const t = setInterval(() => setCd(c => {
      if (c <= 1) { clearInterval(t); setScreen("login"); setVoter(null); setConfirm(""); return 5; }
      return c - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [screen]);

  useEffect(() => {
    if (!chartRef.current) return;
    const canvas = chartRef.current, ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0,0,W,H);
    const vals = CANDIDATES.map(c => tally[c.id]||0);
    const max = Math.max(...vals,1);
    const bw = Math.floor((W-40)/CANDIDATES.length)-8;
    const cols = [C.red,C.gold,"#0a5c2a",C.navy];
    CANDIDATES.forEach((c,i) => {
      const x=20+i*(bw+8), bh=Math.floor((vals[i]/max)*(H-44)), y=H-28-bh;
      ctx.fillStyle=cols[i]; ctx.fillRect(x,y,bw,bh);
      ctx.fillStyle=C.gold; ctx.fillRect(x,y,bw,3);
      ctx.fillStyle="#f0f4f8"; ctx.font="bold 12px system-ui"; ctx.textAlign="center";
      ctx.fillText(vals[i],x+bw/2,y-5);
      ctx.fillStyle=C.muted; ctx.font="10px system-ui";
      ctx.fillText(c.name.split(" ")[0],x+bw/2,H-8);
    });
  },[tally,screen]);

  // ── FINGERPRINT LOGIC ─────────────────────────────────────────────────────
  function startPressingFinger() {
    if (fpPhase !== "waiting") return;
    setFpPhase("pressing");
    setFpPulse(true);

    // Add ripple
    const id = Date.now();
    setFpRipples(r => [...r, id]);
    setTimeout(() => setFpRipples(r => r.filter(x => x !== id)), 1000);

    // If held for 2.5s → start scanning
    fpHoldRef.current = setTimeout(() => {
      setFpPhase("scanning");
      setFpProgress(0);
      setFpPulse(false);
      let p = 0;
      fpProgressRef.current = setInterval(() => {
        p += 1.5;
        setFpProgress(Math.min(p, 100));
        if (p >= 100) {
          clearInterval(fpProgressRef.current);
          setTimeout(() => setFpPhase("success"), 200);
          setTimeout(() => {
            setScreen("ballot");
            setFpPhase("waiting");
            setFpProgress(0);
          }, 1800);
        }
      }, 40);
    }, 400);
  }

  function stopPressingFinger() {
    if (fpPhase === "scanning" || fpPhase === "success") return;
    clearTimeout(fpHoldRef.current);
    clearInterval(fpProgressRef.current);
    if (fpPhase === "pressing") {
      setFpPhase("failed");
      setFpPulse(false);
      setTimeout(() => setFpPhase("waiting"), 1500);
    }
  }

  function login() {
    if (!uid.trim() || !pw.trim()) return alert("Enter ID and password");
    setVoter({ id:uid.trim().toUpperCase(), name:NAMES[Math.floor(Math.random()*NAMES.length)], area:AREAS[Math.floor(Math.random()*AREAS.length)] });
    setFpPhase("waiting"); setFpProgress(0);
    setScreen("fingerprint");
  }

  function castBallot() {
    if (confirm !== "I CONFIRM") return alert('Type "I CONFIRM"');
    setScanStep(1); setScanDone(false); setScreen("scan");
    setTimeout(() => setScanStep(2), 1200);
    setTimeout(() => setScanStep(3), 3000);
    setTimeout(() => { setScanStep(4); setScanDone(true); }, 5000);
  }

  function proceed() {
    const cid = CANDIDATES[sel].id;
    setTally(p => ({...p,[cid]:(p[cid]||0)+1}));
    setReceipt({ code:`BV-${Math.random().toString(36).slice(2,10).toUpperCase()}`, hash:`sha256:${Math.random().toString(36).slice(2,20)}` });
    setScreen("receipt");
  }

  const total = Object.values(tally).reduce((a,b)=>a+b,0);
  const turnout = Math.min(100,Math.round((total/500)*100));
  const circ=163, ringOff=circ*(1-cd/5);
  const card = (ex={}) => ({ background:C.navy2, border:`1px solid rgba(200,169,81,0.2)`, borderTop:`3px solid ${C.gold}`, borderRadius:"3px", padding:"22px", ...ex });
  const inp  = { width:"100%", padding:"10px 12px", background:"rgba(255,255,255,0.06)", border:`1px solid rgba(200,169,81,0.25)`, borderRadius:"3px", color:"#f0f4f8", fontSize:"14px", boxSizing:"border-box", marginTop:"6px" };
  const lbl  = { display:"block", fontSize:"10px", fontWeight:700, color:C.gold, letterSpacing:"0.12em", textTransform:"uppercase", marginTop:"14px" };

  // Sensor ring colour based on phase
  const ringColor = fpPhase==="success"?"rgba(74,222,128,0.6)":fpPhase==="failed"?"rgba(220,38,38,0.5)":fpPhase==="scanning"?"rgba(200,169,81,0.6)":fpPhase==="pressing"?"rgba(200,169,81,0.4)":"rgba(200,169,81,0.2)";
  const iconColor = fpPhase==="success"?"#4ade80":fpPhase==="failed"?"#fca5a5":C.gold;

  const scanRow = (icon,label,msg,step) => {
    const s = scanStep>step?"pass":scanStep===step?"scanning":"idle";
    return (
      <div style={{ display:"flex", alignItems:"center", gap:"12px", padding:"11px 13px", border:`1px solid ${s==="pass"?"rgba(74,222,128,0.3)":s==="scanning"?"rgba(200,169,81,0.3)":"rgba(255,255,255,0.07)"}`, background:s==="pass"?"rgba(74,222,128,0.04)":"rgba(255,255,255,0.01)", borderRadius:"2px", marginBottom:"7px", transition:"all .3s" }}>
        <span style={{ fontSize:"1.2rem", animation:s==="scanning"?"pulse 1s infinite":"none" }}>{icon}</span>
        <div style={{ flex:1 }}>
          <strong style={{ display:"block", fontSize:"12px", color:"#fff", marginBottom:"2px" }}>{label}</strong>
          <span style={{ fontSize:"11px", color:C.muted }}>{s==="pass"?msg:s==="scanning"?"Scanning…":"Waiting…"}</span>
        </div>
        <span style={{ fontSize:"11px", fontWeight:800, color:s==="pass"?"#4ade80":s==="scanning"?C.gold:C.muted, minWidth:"42px", textAlign:"right" }}>{s==="pass"?"PASS":s==="scanning"?"…":"—"}</span>
      </div>
    );
  };

  return (
    <div style={{ minHeight:"100vh", background:`linear-gradient(180deg,#071a30 0%,${C.navy} 100%)`, color:"#f0f4f8", fontFamily:"system-ui,sans-serif" }}>
      <style>{`
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.3}}
        @keyframes fpRing{0%,100%{transform:scale(1);opacity:.5}50%{transform:scale(1.1);opacity:1}}
        @keyframes ripple{0%{transform:scale(0.8);opacity:0.8}100%{transform:scale(2.4);opacity:0}}
        @keyframes sweep{0%{top:18px;opacity:0}10%{opacity:1}90%{opacity:1}100%{top:148px;opacity:0}}
        @keyframes successPop{0%{transform:scale(0.7)}60%{transform:scale(1.12)}100%{transform:scale(1)}}
        @keyframes shake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px)}40%{transform:translateX(7px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
        @keyframes glow{0%,100%{transform:scale(1);opacity:.7}50%{transform:scale(1.18);opacity:1}}
        @keyframes scanLine{0%{top:-2px;opacity:0}5%{opacity:1}95%{opacity:1}100%{top:100%;opacity:0}}
        input::placeholder{color:rgba(240,235,224,0.25)} *{box-sizing:border-box}
        .fp-sensor{touch-action:none;user-select:none;-webkit-user-select:none;}
      `}</style>

      {/* Stars + flag */}
      <div style={{ height:"6px", background:C.navy, overflow:"hidden", display:"flex", alignItems:"center", justifyContent:"center" }}>
        <span style={{ fontSize:"5px", letterSpacing:"4px", color:C.gold, whiteSpace:"nowrap" }}>{"★ ".repeat(30)}</span>
      </div>
      <div style={{ height:"3px", background:`linear-gradient(90deg,${C.red} 33.3%,#f5f5f5 33.3% 66.6%,#002868 66.6%)` }} />

      {/* Topbar */}
      <header style={{ padding:"16px 28px", borderBottom:`2px solid ${C.gold}`, background:C.navy, display:"flex", justifyContent:"space-between", alignItems:"center", position:"sticky", top:"9px", zIndex:50 }}>
        <div style={{ display:"flex", alignItems:"center", gap:"14px" }}>
          <div style={{ width:"48px", height:"48px", borderRadius:"50%", border:`2px solid ${C.gold}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:"1.5rem", background:C.navy2 }}>🦅</div>
          <div>
            <p style={{ margin:0, fontSize:"10px", fontWeight:700, letterSpacing:"0.22em", textTransform:"uppercase", color:C.gold }}>BharatVote · Federal Election System</p>
            <h1 style={{ margin:0, fontSize:"20px", fontWeight:800, fontFamily:"Georgia,serif", color:"#fff" }}>Election Console</h1>
          </div>
        </div>
        {voter && <button onClick={()=>{setVoter(null);setScreen("login");setConfirm("");}} style={{ background:"none", border:`1px solid ${C.gold}`, color:"#f0f4f8", borderRadius:"3px", padding:"8px 14px", cursor:"pointer", fontSize:"11px", fontWeight:700 }}>Sign out</button>}
      </header>

      {/* ── LOGIN ── */}
      {screen==="login" && (
        <main style={{ maxWidth:"480px", margin:"60px auto", padding:"0 20px" }}>
          <div style={{ height:"4px", borderRadius:"2px", background:`linear-gradient(90deg,${C.red} 33.3%,#f5f5f5 33.3% 66.6%,#138808 66.6%)`, marginBottom:"28px" }} />
          <div style={card()}>
            <h2 style={{ margin:"0 0 4px", fontFamily:"Georgia,serif", color:"#fff" }}>Voter Check-In</h2>
            <p style={{ margin:"0 0 20px", fontSize:"12px", color:C.muted }}>Enter any Voter ID and password — new accounts created automatically.</p>
            <label style={lbl}>Voter ID</label>
            <input value={uid} onChange={e=>setUid(e.target.value)} placeholder="e.g. VTR-200099" style={inp} onKeyPress={e=>e.key==="Enter"&&login()} />
            <label style={lbl}>Password</label>
            <input type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="Any password" style={inp} onKeyPress={e=>e.key==="Enter"&&login()} />
            <button onClick={login} style={{ width:"100%", padding:"12px", background:C.red, color:"#fff", fontWeight:800, fontSize:"13px", letterSpacing:"0.08em", textTransform:"uppercase", border:`2px solid ${C.gold}`, borderRadius:"3px", cursor:"pointer", marginTop:"18px" }}>Verify Voter →</button>
          </div>
          <div style={{ ...card(), marginTop:"14px" }}>
            <p style={{ margin:"0 0 10px", fontSize:"10px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.12em", color:C.gold }}>Live Tally</p>
            {CANDIDATES.map(c=>(
              <div key={c.id} style={{ display:"flex", justifyContent:"space-between", padding:"7px 0", borderBottom:`1px solid rgba(255,255,255,0.05)`, fontSize:"13px" }}>
                <span>{c.symbol} {c.name}</span><strong style={{ color:C.gold }}>{tally[c.id]||0}</strong>
              </div>
            ))}
          </div>
        </main>
      )}

      {/* ── FINGERPRINT SCREEN ── */}
      {screen==="fingerprint" && (
        <div style={{ position:"fixed", inset:0, zIndex:10000, display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(3,8,20,0.98)", backdropFilter:"blur(14px)", padding:"20px" }}>
          <div style={{ background:"#0a1e3a", border:`1px solid rgba(200,169,81,0.25)`, borderTop:`4px solid ${C.gold}`, borderRadius:"4px", padding:"3rem 2.5rem", width:"100%", maxWidth:"420px", textAlign:"center" }}>

            <span style={{ display:"block", fontSize:"10px", fontWeight:700, letterSpacing:"0.25em", textTransform:"uppercase", color:"rgba(200,169,81,0.65)", marginBottom:"8px" }}>BharatVote · Identity Verification</span>
            <h2 style={{ margin:"0 0 6px", fontFamily:"Georgia,serif", fontSize:"1.8rem", color:"#fff" }}>Fingerprint Scan</h2>
            <p style={{ margin:"0 0 2rem", fontSize:"12px", color:C.muted, lineHeight:1.6 }}>
              {fpPhase==="waiting"   && "Press and hold your finger on the sensor below."}
              {fpPhase==="pressing"  && "Keep holding… detecting your fingerprint."}
              {fpPhase==="scanning"  && "Scanning your fingerprint… please hold still."}
              {fpPhase==="success"   && "✓ Fingerprint verified! Taking you to your ballot."}
              {fpPhase==="failed"    && "Lift detected too early. Press and hold again."}
            </p>

            {/* ── SENSOR ── */}
            <div style={{ position:"relative", width:"200px", height:"200px", margin:"0 auto 1.5rem", display:"flex", alignItems:"center", justifyContent:"center" }}>

              {/* Outer rings */}
              {[200,160,120].map((s,i) => (
                <div key={s} style={{
                  position:"absolute", width:s, height:s, borderRadius:"50%",
                  border:`1.5px solid ${ringColor}`,
                  animation: (fpPhase==="pressing"||fpPhase==="scanning") ? `fpRing 1.8s ease-in-out infinite ${i*0.25}s` : "none",
                  transition:"border-color 0.3s",
                  opacity: fpPhase==="waiting"?0.3:1
                }} />
              ))}

              {/* Ripples when pressing */}
              {fpRipples.map(id => (
                <div key={id} style={{ position:"absolute", width:"90px", height:"90px", borderRadius:"50%", border:`2px solid ${C.gold}`, animation:"ripple 1s ease-out forwards", pointerEvents:"none" }} />
              ))}

              {/* Main sensor button */}
              <div
                className="fp-sensor"
                onMouseDown={startPressingFinger}
                onMouseUp={stopPressingFinger}
                onMouseLeave={stopPressingFinger}
                onTouchStart={e=>{e.preventDefault();startPressingFinger();}}
                onTouchEnd={e=>{e.preventDefault();stopPressingFinger();}}
                style={{
                  position:"relative", zIndex:5,
                  width:"90px", height:"90px", borderRadius:"50%",
                  border:`3px solid ${ringColor}`,
                  background: fpPhase==="success"?"rgba(74,222,128,0.12)":fpPhase==="failed"?"rgba(220,38,38,0.1)":fpPhase==="pressing"||fpPhase==="scanning"?"rgba(200,169,81,0.12)":"rgba(200,169,81,0.06)",
                  display:"flex", alignItems:"center", justifyContent:"center",
                  cursor: fpPhase==="success"||fpPhase==="scanning"?"default":"pointer",
                  transition:"all 0.2s",
                  boxShadow: fpPhase==="pressing"||fpPhase==="scanning"?`0 0 28px rgba(200,169,81,0.35)`:"none",
                  animation: fpPhase==="failed"?"shake 0.4s ease":fpPhase==="success"?"successPop 0.4s ease":"none",
                  color:iconColor,
                }}
              >
                {fpPhase==="success" ? (
                  <svg viewBox="0 0 40 40" width="44" height="44" fill="none">
                    <path d="M8 20l9 9 15-15" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                ) : fpPhase==="failed" ? (
                  <svg viewBox="0 0 40 40" width="44" height="44" fill="none">
                    <path d="M12 12l16 16M28 12L12 28" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
                  </svg>
                ) : (
                  <svg viewBox="0 0 64 64" width="44" height="44" fill="none">
                    <path d="M32 8C19.85 8 10 17.85 10 30c0 8.28 4.48 15.52 11.2 19.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M32 8c12.15 0 22 9.85 22 22 0 8.28-4.48 15.52-11.2 19.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M32 16c-7.73 0-14 6.27-14 14 0 5.52 3.18 10.32 7.84 12.72" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M32 16c7.73 0 14 6.27 14 14 0 5.52-3.18 10.32-7.84 12.72" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M32 24c-3.31 0-6 2.69-6 6 0 2.32 1.32 4.34 3.26 5.36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <path d="M32 24c3.31 0 6 2.69 6 6 0 2.32-1.32 4.34-3.26 5.36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                    <circle cx="32" cy="30" r="2.5" fill="currentColor"/>
                  </svg>
                )}
                {/* Sweep line during scan */}
                {fpPhase==="scanning" && (
                  <div style={{ position:"absolute", left:"8px", right:"8px", height:"2px", background:`linear-gradient(90deg,transparent,rgba(200,169,81,0.9),transparent)`, borderRadius:"1px", animation:"sweep 1.2s ease-in-out infinite", pointerEvents:"none" }} />
                )}
              </div>
            </div>

            {/* Instruction label */}
            <p style={{ fontSize:"12px", fontWeight:600, color:fpPhase==="success"?"#4ade80":fpPhase==="failed"?"#fca5a5":fpPhase==="pressing"||fpPhase==="scanning"?C.gold:C.muted, margin:"0 0 1.25rem", letterSpacing:"0.05em" }}>
              {fpPhase==="waiting"  && "👆 Press & hold the sensor"}
              {fpPhase==="pressing" && "🔒 Hold still…"}
              {fpPhase==="scanning" && "⚡ Reading fingerprint…"}
              {fpPhase==="success"  && "✓ Identity confirmed"}
              {fpPhase==="failed"   && "✗ Too quick — try again"}
            </p>

            {/* Progress bar */}
            <div style={{ width:"100%", height:"5px", background:"rgba(255,255,255,0.07)", borderRadius:"3px", overflow:"hidden", marginBottom:"2rem" }}>
              <div style={{ height:"100%", width:`${fpProgress}%`, background:fpPhase==="success"?"#4ade80":`linear-gradient(90deg,${C.red},${C.gold})`, borderRadius:"3px", transition:"width 0.04s linear" }} />
            </div>

            <button onClick={()=>{setScreen("ballot");setFpPhase("waiting");setFpProgress(0);}} style={{ padding:"9px 18px", background:"none", color:"rgba(232,237,242,0.25)", border:"1px solid rgba(255,255,255,0.07)", borderRadius:"2px", cursor:"pointer", fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase" }}>Use Password Instead</button>
          </div>
        </div>
      )}

      {/* ── BALLOT ── */}
      {screen==="ballot" && voter && (
        <main style={{ maxWidth:"780px", margin:"28px auto", padding:"0 20px" }}>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:"10px", marginBottom:"16px" }}>
            {[["Identity",voter.name],["Constituency",voter.area],["Biometric","✓ Fingerprint Verified"]].map(([l,v])=>(
              <div key={l} style={{ background:C.navy2, border:`1px solid rgba(255,255,255,0.07)`, borderLeft:`3px solid ${C.red}`, borderRadius:"2px", padding:"12px 14px" }}>
                <span style={{ display:"block", fontSize:"10px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", color:C.gold, marginBottom:"3px" }}>{l}</span>
                <strong style={{ fontSize:"13px", color:"#fff" }}>{v}</strong>
              </div>
            ))}
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"240px 1fr", gap:"14px" }}>
            <div style={card()}>
              <h3 style={{ margin:"0 0 10px", fontSize:"14px", fontFamily:"Georgia,serif" }}>Live Election</h3>
              <p style={{ margin:"0 0 12px", fontSize:"11px", color:C.muted }}>Lok Sabha Demo 2026 · Live</p>
              {CANDIDATES.map(c=>(
                <div key={c.id} style={{ display:"flex", justifyContent:"space-between", padding:"6px 0", borderBottom:`1px solid rgba(255,255,255,0.05)`, fontSize:"12px" }}>
                  <span>{c.name}</span><strong style={{ color:C.gold }}>{tally[c.id]||0}</strong>
                </div>
              ))}
              <p style={{ margin:"14px 0 6px", fontSize:"10px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em", color:C.gold }}>Live Chart</p>
              <canvas ref={chartRef} width={220} height={130} style={{ width:"100%" }} />
              <p style={{ margin:"12px 0 4px", fontSize:"10px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em", color:C.gold }}>Turnout</p>
              <div style={{ height:"7px", background:"rgba(255,255,255,0.07)", borderRadius:"4px", overflow:"hidden" }}>
                <div style={{ height:"100%", width:`${turnout}%`, background:`linear-gradient(90deg,${C.red},${C.gold})`, transition:"width 1s" }} />
              </div>
              <p style={{ margin:"4px 0 0", fontSize:"10px", color:C.muted }}>{total} of 500 ({turnout}%)</p>
            </div>
            <div style={card()}>
              <h2 style={{ margin:"0 0 14px", fontFamily:"Georgia,serif", color:"#fff" }}>Official Ballot</h2>
              {CANDIDATES.map((c,i)=>(
                <div key={c.id} onClick={()=>setSel(i)} style={{ display:"flex", alignItems:"center", gap:"12px", padding:"11px 13px", borderRadius:"2px", border:`1px solid ${sel===i?"rgba(200,169,81,0.5)":"rgba(255,255,255,0.07)"}`, background:sel===i?"rgba(200,169,81,0.06)":"rgba(255,255,255,0.02)", marginBottom:"8px", cursor:"pointer", transition:"all .2s" }}>
                  <input type="radio" readOnly checked={sel===i} style={{ width:"17px", height:"17px", accentColor:C.gold }} />
                  <span style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", width:"32px", height:"26px", background:"rgba(10,34,64,0.8)", border:`1px solid rgba(200,169,81,0.3)`, borderRadius:"2px", fontSize:"13px" }}>{c.symbol}</span>
                  <div>
                    <strong style={{ display:"block", fontSize:"13px", color:"#fff" }}>{c.name}</strong>
                    <span style={{ fontSize:"11px", color:C.muted }}>{c.party}</span>
                  </div>
                </div>
              ))}
              <label style={lbl}>Type "I CONFIRM"</label>
              <input value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="I CONFIRM" style={inp} />
              <button onClick={castBallot} style={{ width:"100%", padding:"12px", background:C.red, color:"#fff", fontWeight:800, fontSize:"13px", letterSpacing:"0.08em", textTransform:"uppercase", border:`2px solid ${C.gold}`, borderRadius:"3px", cursor:"pointer", marginTop:"12px" }}>Cast Ballot</button>
            </div>
          </div>
        </main>
      )}

      {/* ── SCAN MODAL ── */}
      {screen==="scan" && (
        <div style={{ position:"fixed", inset:0, background:"rgba(4,6,12,0.95)", backdropFilter:"blur(8px)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:9000, padding:"20px" }}>
          <div style={{ background:C.navy, border:`1px solid rgba(200,169,81,0.25)`, borderTop:`4px solid ${C.gold}`, borderRadius:"3px", padding:"30px 26px", width:"100%", maxWidth:"460px" }}>
            <span style={{ fontSize:"10px", fontWeight:700, letterSpacing:"0.22em", textTransform:"uppercase", color:C.gold }}>Federal Election System · Pre-Vote Security</span>
            <h2 style={{ margin:"6px 0 4px", fontFamily:"Georgia,serif", fontSize:"22px", color:"#fff" }}>Environment Scan</h2>
            <p style={{ margin:"0 0 20px", fontSize:"12px", color:C.muted }}>Verifying your surroundings before ballot is accepted.</p>
            {scanRow("📍","Polling Area GPS","Inside authorised polling area.",1)}
            {scanRow("📡","Nearby Device Scan","No suspicious devices detected.",2)}
            {scanRow("📷","Camera Privacy Check","No person detected nearby.",3)}
            {scanRow("🎤","Audio Environment","Area is quiet — no voices.",4)}
            {scanDone && <div style={{ padding:"11px", borderRadius:"2px", margin:"14px 0 12px", fontSize:"12px", textAlign:"center", background:"rgba(74,222,128,0.07)", border:"1px solid rgba(74,222,128,0.25)", color:"#4ade80" }}>✓ All checks passed. Your environment is secure.</div>}
            <div style={{ display:"flex", gap:"10px", justifyContent:"flex-end" }}>
              {scanDone && <button onClick={proceed} style={{ padding:"9px 18px", background:"rgba(74,222,128,0.1)", color:"#4ade80", border:"1px solid rgba(74,222,128,0.3)", borderRadius:"2px", cursor:"pointer", fontWeight:700, fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase" }}>Proceed to Vote</button>}
              <button onClick={()=>setScreen("ballot")} style={{ padding:"9px 18px", background:"none", color:C.muted, border:"1px solid rgba(255,255,255,0.08)", borderRadius:"2px", cursor:"pointer", fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* ── RECEIPT ── */}
      {screen==="receipt" && receipt && (
        <div style={{ position:"fixed", inset:0, background:"rgba(3,7,18,0.85)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:9000, padding:"20px" }}>
          <div style={{ ...card(), width:"100%", maxWidth:"460px" }}>
            <h2 style={{ margin:"0 0 6px", fontFamily:"Georgia,serif", color:"#4ade80" }}>✓ Ballot Accepted</h2>
            <p style={{ margin:"0 0 16px", fontSize:"12px", color:C.muted }}>Your receipt proves acceptance without revealing your choice.</p>
            <code style={{ display:"block", padding:"11px", background:"rgba(255,255,255,0.04)", border:`1px solid rgba(200,169,81,0.2)`, borderRadius:"2px", color:"#4ade80", fontSize:"11px", overflowWrap:"anywhere", marginBottom:"14px" }}>{receipt.code} / {receipt.hash}</code>
            {[["ZK Verifier","eligible-voter-v1"],["Biometric","Fingerprint Verified ✓"],["Status","Sealed & Recorded"]].map(([l,v])=>(
              <div key={l} style={{ padding:"9px 11px", background:"rgba(255,255,255,0.03)", border:`1px solid rgba(200,169,81,0.15)`, borderRadius:"2px", marginBottom:"7px" }}>
                <span style={{ display:"block", fontSize:"10px", fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", color:C.gold, marginBottom:"3px" }}>{l}</span>
                <strong style={{ fontSize:"11px", color:"#86efac" }}>{v}</strong>
              </div>
            ))}
            <button onClick={()=>setScreen("intro")} style={{ width:"100%", padding:"12px", background:C.red, color:"#fff", fontWeight:800, fontSize:"13px", letterSpacing:"0.08em", textTransform:"uppercase", border:`2px solid ${C.gold}`, borderRadius:"3px", cursor:"pointer", marginTop:"14px" }}>Done</button>
          </div>
        </div>
      )}

      {/* ── PRIVACY INTRO ── */}
      {screen==="intro" && (
        <div style={{ position:"fixed", inset:0, background:"#040d1a", display:"flex", alignItems:"center", justifyContent:"center", flexDirection:"column", zIndex:9999, overflow:"hidden" }}>
          <div style={{ position:"absolute", width:"600px", height:"600px", borderRadius:"50%", background:"radial-gradient(circle,rgba(178,34,52,0.08) 0%,transparent 70%)", animation:"glow 4s ease-in-out infinite", pointerEvents:"none" }} />
          <div style={{ position:"absolute", left:0, right:0, height:"1px", background:`linear-gradient(90deg,transparent,rgba(200,169,81,0.4),transparent)`, animation:"scanLine 3.5s linear infinite", pointerEvents:"none" }} />
          <div style={{ position:"relative", textAlign:"center", padding:"2rem", maxWidth:"600px" }}>
            <div style={{ width:"76px", height:"76px", borderRadius:"50%", border:`2px solid ${C.gold}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:"2.2rem", background:"rgba(10,34,64,0.8)", margin:"0 auto 22px" }}>🦅</div>
            <p style={{ margin:"0 0 10px", fontSize:"10px", fontWeight:700, letterSpacing:"0.25em", textTransform:"uppercase", color:"rgba(200,169,81,0.75)" }}>Federal Election System · Secure Ballot</p>
            <h1 style={{ margin:"0 0 18px", fontSize:"clamp(3rem,9vw,5.5rem)", fontWeight:900, lineHeight:.93, fontFamily:"Georgia,serif", color:"#fff" }}>Your Vote<br /><span style={{ color:C.gold }}>Is Sealed.</span></h1>
            <p style={{ margin:"0 0 24px", fontSize:"14px", fontWeight:300, color:"rgba(232,237,242,0.42)", lineHeight:1.75 }}>Your ballot has been cryptographically sealed.<br />No one can link your identity to your choice.</p>
            <div style={{ display:"flex", gap:"7px", justifyContent:"center", flexWrap:"wrap", marginBottom:"28px" }}>
              {["Zero-Knowledge Proof","Fingerprint Verified","Anonymised Receipt","Federally Auditable"].map(b=>(
                <span key={b} style={{ fontSize:"9px", fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", color:"rgba(200,169,81,0.85)", border:"1px solid rgba(200,169,81,0.2)", borderRadius:"2px", padding:"3px 9px", background:"rgba(200,169,81,0.05)" }}>{b}</span>
              ))}
            </div>
            <div style={{ width:"34px", height:"1px", background:"rgba(200,169,81,0.4)", margin:"0 auto 26px" }} />
            <div style={{ position:"relative", width:"56px", height:"56px", margin:"0 auto 14px" }}>
              <svg viewBox="0 0 58 58" style={{ position:"absolute", inset:0, transform:"rotate(-90deg)" }}>
                <circle cx="29" cy="29" r="26" fill="none" stroke="rgba(200,169,81,0.15)" strokeWidth="2"/>
                <circle cx="29" cy="29" r="26" fill="none" stroke={C.gold} strokeWidth="2" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={ringOff} style={{ transition:"stroke-dashoffset 1s linear" }}/>
              </svg>
              <span style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:"19px", fontWeight:900, color:C.gold }}>{cd}</span>
            </div>
            <button onClick={()=>{setScreen("login");setVoter(null);setConfirm("");}} style={{ background:"none", border:"none", color:"rgba(232,237,242,0.28)", cursor:"pointer", fontSize:"10px", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", padding:"8px 14px" }}>Return to home</button>
          </div>
        </div>
      )}
    </div>
  );
}
