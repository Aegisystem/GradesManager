/**
 * Admins are the emails listed in the ADMIN_EMAILS secret, separated by
 * commas or whitespace. Matching ignores case.
 */
export function isAdminEmail(email: string, adminEmails: string | undefined): boolean {
  const wanted = email.trim().toLowerCase();
  if (!wanted || !adminEmails) return false;
  return adminEmails
    .split(/[\s,]+/)
    .map((entry) => entry.trim().toLowerCase())
    .some((entry) => entry !== "" && entry === wanted);
}
