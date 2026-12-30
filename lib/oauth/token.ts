/** True for tokens issued to a third-party OAuth client. Does not verify the signature. */
export function isOAuthClientToken(accessToken: string | undefined): boolean {
  const payload = accessToken?.split('.')[1];
  if (!payload) return false;
  try {
    return Boolean(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).client_id);
  } catch {
    return false;
  }
}
