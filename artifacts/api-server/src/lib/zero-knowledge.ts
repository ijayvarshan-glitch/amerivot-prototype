import { sha256 } from "./crypto-utils.js";

export function createEligibilityProofRequest({
  electionId,
  voterIdOfficial,
  constituencyId,
}: {
  electionId: string;
  voterIdOfficial: string;
  constituencyId: string;
}) {
  return {
    circuit: "eligible-voter-v1",
    publicInputs: {
      election_id: electionId,
      constituency_id: constituencyId,
    },
    privateInputsRequired: [
      "voter_registry_membership_witness",
      "identity_verification_claim",
      "voter_secret",
    ],
    nullifierSeed: sha256(`${electionId}:${voterIdOfficial}`),
  };
}

export function verifyEligibilityProofPlaceholder({
  proof,
  publicInputs,
}: {
  proof: string;
  publicInputs?: { election_id?: string; constituency_id?: string };
}) {
  return {
    verified: Boolean(proof && publicInputs?.election_id && publicInputs?.constituency_id),
    mode: "placeholder-connect-snark-verifier-in-production",
    verifier: "eligible-voter-v1",
  };
}

export function createBallotSecrecyCommitment({
  electionId,
  candidateId,
  receiptHash,
}: {
  electionId: string;
  candidateId: string;
  receiptHash: string;
}) {
  return {
    election_id: electionId,
    ballot_commitment: sha256(`${electionId}:${candidateId}:${receiptHash}`),
    proof_type: "ballot-inclusion-without-voter-linkage",
  };
}
