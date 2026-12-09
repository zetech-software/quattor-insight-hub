export function normalizeInvitation(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const entry = body as Record<string, unknown>;
  if (typeof entry.fullName !== "string" || typeof entry.email !== "string") return null;
  if (entry.role !== "admin" && entry.role !== "tech" && entry.role !== "client") return null;
  if (entry.verifiedRecipient !== true || typeof entry.temporaryPassword !== "string") return null;

  const fullName = entry.fullName.trim().replace(/\s+/g, " ");
  const email = entry.email.trim().toLowerCase();
  const temporaryPassword = entry.temporaryPassword;
  // An initial password is set by the operator in an authorized secure
  // password manager. Follow bcrypt's byte limit, not a character estimate.
  const passwordSize = new TextEncoder().encode(temporaryPassword).length;
  if (fullName.length < 2 || fullName.length > 120
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || passwordSize < 16 || passwordSize > 72 || !/[A-Za-z]/.test(temporaryPassword)
    || !/[0-9]/.test(temporaryPassword) || !/[^\p{L}\p{N}\s]/u.test(temporaryPassword)) return null;

  return { fullName, email, role: entry.role, temporaryPassword };
}
