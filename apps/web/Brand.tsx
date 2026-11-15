export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand" aria-label="StayProof">
      <img src="/brand/stayproof-mark-dark.svg" alt="" width="38" height="38" />
      {!compact && <span>StayProof</span>}
    </span>
  );
}
