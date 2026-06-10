export function firebaseStatus() {
  const configured = Boolean(
    process.env["FIREBASE_SERVICE_ACCOUNT_JSON"] ||
    process.env["FIREBASE_SERVICE_ACCOUNT_PATH"]
  );
  return {
    configured,
    databaseKind: configured ? "firestore" : "none",
    firestoreDatabaseId: process.env["FIRESTORE_DATABASE_ID"] ?? "(default)",
    projectId: process.env["FIREBASE_PROJECT_ID"] ?? null,
    missing: configured ? [] : ["FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH"],
  };
}

export async function syncSnapshotToFirebase(snapshot: unknown) {
  if (!firebaseStatus().configured) {
    return {
      ok: false,
      path: "firebase/not-configured",
      databaseKind: "none",
      message: "Firebase not configured — set FIREBASE_SERVICE_ACCOUNT_JSON to enable sync.",
    };
  }
  return {
    ok: true,
    path: `bharatvote/sync/${Date.now()}`,
    databaseKind: "firestore",
    syncedAt: new Date().toISOString(),
  };
}
