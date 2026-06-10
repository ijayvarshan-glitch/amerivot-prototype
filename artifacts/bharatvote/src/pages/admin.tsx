import { useState } from "react";
import {
  useGetSession,
  useLogout,
  useGetAdminOverview,
  useCreateElection,
  useGetFirebaseStatus,
  useSyncFirebase,
  useGetProductionReadiness,
  useGetProductionComponents,
  getGetAdminOverviewQueryKey,
  getGetFirebaseStatusQueryKey,
  getGetElectionsQueryKey,
  getGetSessionQueryKey,
  getGetProductionReadinessQueryKey,
  getGetProductionComponentsQueryKey,
  setCsrfToken,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";

type AdminTab = "overview" | "elections" | "firebase" | "production";

function Badge({ label, color }: { label: string; color: "green" | "amber" | "red" | "blue" | "gray" }) {
  const map = {
    green: "bg-green-500/10 text-green-400 border border-green-500/20",
    amber: "bg-amber-500/10 text-amber-400 border border-amber-500/20",
    red: "bg-destructive/10 text-red-400 border border-destructive/20",
    blue: "bg-blue-500/10 text-blue-400 border border-blue-500/20",
    gray: "bg-muted text-muted-foreground",
  };
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${map[color]}`}>{label}</span>;
}

export default function AdminDashboard() {
  const queryClient = useQueryClient();
  const [_location, setLocation] = useLocation();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [electionForm, setElectionForm] = useState({ title: "", start_at: "", end_at: "", candidates: "", constituencies: "" });
  const [createSuccess, setCreateSuccess] = useState("");
  const [createError, setCreateError] = useState("");
  const [syncMsg, setSyncMsg] = useState("");

  const { data: session } = useGetSession({ query: { queryKey: getGetSessionQueryKey() } });
  const { data: overview, isLoading: overviewLoading } = useGetAdminOverview({
    query: { queryKey: getGetAdminOverviewQueryKey(), enabled: tab === "overview" },
  });
  const { data: firebaseStatus } = useGetFirebaseStatus({
    query: { queryKey: getGetFirebaseStatusQueryKey(), enabled: tab === "firebase" },
  });
  const { data: readiness } = useGetProductionReadiness({
    query: { queryKey: getGetProductionReadinessQueryKey(), enabled: tab === "production" },
  });
  const { data: components } = useGetProductionComponents({
    query: { queryKey: getGetProductionComponentsQueryKey(), enabled: tab === "production" },
  });

  const logout = useLogout({
    mutation: {
      onSuccess: () => {
        setCsrfToken(null);
        queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey() });
        setLocation("/");
      },
    },
  });

  const createElection = useCreateElection({
    mutation: {
      onSuccess: () => {
        setCreateSuccess("Election created successfully.");
        setCreateError("");
        setElectionForm({ title: "", start_at: "", end_at: "", candidates: "", constituencies: "" });
        queryClient.invalidateQueries({ queryKey: getGetElectionsQueryKey() });
      },
      onError: (e: unknown) => setCreateError((e as { message?: string }).message ?? "Failed to create election"),
    },
  });

  const syncFirebase = useSyncFirebase({
    mutation: {
      onSuccess: (data) => {
        const d = data as { syncOk?: boolean; message?: string; syncedAt?: string; path?: string };
        setSyncMsg(d?.syncOk ? `Synced at ${d?.syncedAt ?? "now"} — path: ${d?.path}` : (d?.message ?? "Sync result received"));
        queryClient.invalidateQueries({ queryKey: getGetFirebaseStatusQueryKey() });
      },
      onError: (e: unknown) => setSyncMsg((e as { message?: string }).message ?? "Sync failed"),
    },
  });

  const handleCreateElection = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");
    setCreateSuccess("");
    createElection.mutate({ data: electionForm });
  };

  const voters = (overview as { voters?: unknown[] } | undefined)?.voters ?? [];
  const votesAccepted = (overview as { votesAccepted?: number } | undefined)?.votesAccepted ?? 0;
  const auditLog = (overview as { auditLog?: unknown[] } | undefined)?.auditLog ?? [];
  const tallyData = (overview as { tally?: Record<string, Record<string, number>> } | undefined)?.tally ?? {};

  const tabs: { id: AdminTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "elections", label: "Elections" },
    { id: "firebase", label: "Firebase" },
    { id: "production", label: "Production" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border py-4 px-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black tracking-tight text-primary">
            BHARAT<span className="text-foreground">VOTE</span>
            <span className="text-xs text-muted-foreground font-normal ml-3 uppercase tracking-widest">Mission Control</span>
          </h1>
          <p className="text-xs text-muted-foreground">{(session as { email?: string } | undefined)?.email}</p>
        </div>
        <button onClick={() => logout.mutate()} className="text-sm text-muted-foreground hover:text-foreground border border-border rounded px-3 py-1.5 hover:bg-card transition-colors">
          Logout
        </button>
      </header>

      <div className="border-b border-border px-6">
        <div className="max-w-7xl mx-auto flex gap-0">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-5 py-3 text-sm font-medium transition-colors ${tab === t.id ? "text-primary border-b-2 border-primary" : "text-muted-foreground hover:text-foreground"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-8">
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div className="bg-card border border-border rounded-lg p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Registered Voters</p>
                <p className="text-3xl font-black text-primary mt-1">{overviewLoading ? "—" : (voters as unknown[]).length}</p>
              </div>
              <div className="bg-card border border-border rounded-lg p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Ballots Accepted</p>
                <p className="text-3xl font-black text-primary mt-1">{overviewLoading ? "—" : votesAccepted}</p>
              </div>
              <div className="bg-card border border-border rounded-lg p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">Tally Elections</p>
                <p className="text-3xl font-black text-primary mt-1">{Object.keys(tallyData).length}</p>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="border-b border-border px-4 py-3">
                <h3 className="font-semibold text-sm">Registered Voters</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">ID</th>
                      <th className="text-left px-4 py-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">Name</th>
                      <th className="text-left px-4 py-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">Constituency</th>
                      <th className="text-left px-4 py-2 text-xs text-muted-foreground font-medium uppercase tracking-wide">KYC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(voters as Record<string, unknown>[]).map((v, i) => (
                      <tr key={i} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-2 font-mono text-xs text-primary">{String(v.voter_id_official ?? v.id ?? "")}</td>
                        <td className="px-4 py-2">{String(v.name ?? "")}</td>
                        <td className="px-4 py-2 text-muted-foreground text-xs">{String(v.constituency ?? v.constituency_id ?? "")}</td>
                        <td className="px-4 py-2">
                          <Badge label={String(v.kycStatus ?? "pending")} color={v.kycStatus === "verified" ? "green" : "amber"} />
                        </td>
                      </tr>
                    ))}
                    {voters.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-4 text-center text-muted-foreground text-sm">No voters registered</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {Object.entries(tallyData).map(([electionId, counts]) => (
                <div key={electionId} className="bg-card border border-border rounded-lg p-4">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Tally — {electionId}</p>
                  {Object.entries(counts).map(([candidateId, votes]) => {
                    const total = Object.values(counts).reduce((s, v) => s + v, 0);
                    const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                    return (
                      <div key={candidateId} className="mb-2">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-mono text-muted-foreground">{candidateId}</span>
                          <span className="font-bold">{votes} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="bg-card border border-border rounded-lg overflow-hidden">
              <div className="border-b border-border px-4 py-3 flex items-center justify-between">
                <h3 className="font-semibold text-sm">Audit Trail</h3>
                <span className="text-xs text-muted-foreground">{(auditLog as unknown[]).length} entries</span>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border">
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium uppercase tracking-wide">Time</th>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium uppercase tracking-wide">Action</th>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium uppercase tracking-wide">Actor</th>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium uppercase tracking-wide">IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(auditLog as Record<string, unknown>[]).map((log, i) => (
                      <tr key={i} className="border-b border-border/40 hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-2 font-mono text-muted-foreground">{String(log.timestamp ?? log.at ?? "").replace("T", " ").slice(0, 19)}</td>
                        <td className="px-4 py-2 font-semibold text-foreground">{String(log.action ?? log.type ?? "")}</td>
                        <td className="px-4 py-2 font-mono text-primary">{String(log.voter_id ?? log.actor ?? "")}</td>
                        <td className="px-4 py-2 text-muted-foreground">{String(log.ip_address ?? log.ip ?? "")}</td>
                      </tr>
                    ))}
                    {auditLog.length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-4 text-center text-muted-foreground">No audit records</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === "elections" && (
          <div className="max-w-xl">
            <div className="bg-card border border-border rounded-lg">
              <div className="border-b border-border px-6 py-4">
                <h2 className="font-bold text-lg">Create Election</h2>
              </div>
              <form onSubmit={handleCreateElection} className="p-6 space-y-4">
                {createSuccess && <div className="px-3 py-2 bg-green-500/10 border border-green-500/20 rounded text-sm text-green-400">{createSuccess}</div>}
                {createError && <div className="px-3 py-2 bg-destructive/10 border border-destructive/20 rounded text-sm text-red-400">{createError}</div>}
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Election Title</label>
                  <input value={electionForm.title} onChange={(e) => setElectionForm({ ...electionForm, title: e.target.value })} placeholder="Lok Sabha 2027"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Start</label>
                    <input type="datetime-local" value={electionForm.start_at} onChange={(e) => setElectionForm({ ...electionForm, start_at: e.target.value })}
                      className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">End</label>
                    <input type="datetime-local" value={electionForm.end_at} onChange={(e) => setElectionForm({ ...electionForm, end_at: e.target.value })}
                      className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Candidates</label>
                  <textarea value={electionForm.candidates} onChange={(e) => setElectionForm({ ...electionForm, candidates: e.target.value })}
                    placeholder={"Candidate Name 1\nCandidate Name 2\nCandidate Name 3"} rows={4}
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none" />
                  <p className="text-xs text-muted-foreground mt-1">One candidate per line</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1 uppercase tracking-wide">Constituencies (optional)</label>
                  <input value={electionForm.constituencies} onChange={(e) => setElectionForm({ ...electionForm, constituencies: e.target.value })} placeholder="Delhi Central, Mumbai North"
                    className="w-full bg-background border border-input rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
                </div>
                <button type="submit" disabled={createElection.isPending}
                  className="w-full bg-primary text-primary-foreground font-semibold py-2.5 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-60">
                  {createElection.isPending ? "Creating..." : "Create Election"}
                </button>
              </form>
            </div>
          </div>
        )}

        {tab === "firebase" && (
          <div className="space-y-6 max-w-xl">
            <div className="bg-card border border-border rounded-lg p-6 space-y-3">
              <h3 className="font-semibold">Firebase Status</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Configured</span>
                  <Badge label={String((firebaseStatus as { configured?: boolean } | undefined)?.configured ?? false)} color={(firebaseStatus as { configured?: boolean } | undefined)?.configured ? "green" : "red"} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Database Kind</span>
                  <span className="font-mono text-xs">{String((firebaseStatus as { databaseKind?: string } | undefined)?.databaseKind ?? "none")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Project ID</span>
                  <span className="font-mono text-xs">{String((firebaseStatus as { projectId?: string } | undefined)?.projectId ?? "not set")}</span>
                </div>
                {((firebaseStatus as { missing?: string[] } | undefined)?.missing ?? []).length > 0 && (
                  <div className="bg-amber-500/10 border border-amber-500/20 rounded px-3 py-2 text-xs text-amber-400">
                    Missing: {((firebaseStatus as { missing?: string[] } | undefined)?.missing ?? []).join(", ")}
                  </div>
                )}
              </div>
              {syncMsg && <div className="bg-card/80 border border-border rounded px-3 py-2 text-xs font-mono text-muted-foreground">{syncMsg}</div>}
              <button onClick={() => { setSyncMsg(""); syncFirebase.mutate(); }} disabled={syncFirebase.isPending}
                className="w-full bg-primary text-primary-foreground font-semibold py-2.5 rounded text-sm hover:bg-primary/90 transition-colors disabled:opacity-60">
                {syncFirebase.isPending ? "Syncing..." : "Sync Database Snapshot to Firebase"}
              </button>
            </div>
          </div>
        )}

        {tab === "production" && (
          <div className="space-y-8">
            <div>
              <h3 className="font-bold text-base mb-4">Production Readiness Matrix</h3>
              <div className="space-y-3">
                {((readiness as { matrix?: Record<string, unknown>[] } | undefined)?.matrix ?? []).map((item, i) => (
                  <div key={i} className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <p className="font-semibold text-sm">{String(item.feature ?? item.area ?? "")}</p>
                      <Badge label={String(item.status ?? "Unknown")} color={String(item.status) === "Ready" ? "green" : String(item.status) === "Partially Ready" ? "amber" : "red"} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-muted-foreground">
                      <div><span className="text-foreground/60">Now:</span> {String(item.currentPrototype ?? item.current ?? "")}</div>
                      <div><span className="text-foreground/60">Needed:</span> {String(item.globalProductionRequirement ?? item.needed ?? "")}</div>
                    </div>
                    <p className="text-xs text-amber-400/80 mt-2">{String(item.vulnerability ?? "")}</p>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-bold text-base mb-4">Production Components</h3>
              <div className="space-y-3">
                {((components as { components?: Record<string, unknown>[] } | undefined)?.components ?? []).map((comp, i) => (
                  <div key={i} className="bg-card border border-border rounded-lg p-4">
                    <div className="flex items-start justify-between gap-3 mb-1">
                      <p className="font-semibold text-sm">{String(comp.area ?? "")}</p>
                      <Badge label={String(comp.status ?? "Needed")} color={String(comp.status) === "Ready" ? "green" : String(comp.status) === "Partially Ready" ? "amber" : "red"} />
                    </div>
                    <div className="text-xs text-muted-foreground space-y-1">
                      <p><span className="text-foreground/60">Current:</span> {String(comp.current ?? "")}</p>
                      <p><span className="text-foreground/60">Needed:</span> {String(comp.needed ?? "")}</p>
                      <p className="text-primary/70"><span className="text-foreground/60">Next step:</span> {String(comp.nextStep ?? "")}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
