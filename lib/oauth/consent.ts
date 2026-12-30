export const scopeDescriptions: Record<string, string> = {
  openid: 'Confirm who you are',
  email: 'See your email address',
  profile: 'See your basic profile',
  phone: 'See your phone number',
};

const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{8,200}$/;

export type ConsentState =
  | { kind: 'error'; message: string }
  | { kind: 'redirect'; url: string }
  | { kind: 'consent'; clientName: string; redirectUri: string; scopes: string[] };

const unavailable: ConsentState = {
  kind: 'error',
  message: 'This authorization request is invalid or has expired. Start again from your MCP client.',
};

export async function loadConsent(oauth: any, authorizationId: unknown): Promise<ConsentState> {
  if (typeof authorizationId !== 'string' || !AUTHORIZATION_ID.test(authorizationId)) return unavailable;
  const { data, error } = await oauth.getAuthorizationDetails(authorizationId);
  if (error || !data) return unavailable;
  if (!('authorization_id' in data)) return { kind: 'redirect', url: data.redirect_url };
  return {
    kind: 'consent',
    clientName: data.client?.name || 'Unnamed application',
    redirectUri: data.redirect_uri,
    scopes: String(data.scope ?? '').split(' ').filter(Boolean),
  };
}

/** Returns where to send the browser. Approval requires a Nexus team membership. */
export async function decideConsent(
  oauth: any, authorizationId: unknown, decision: unknown, hasMembership: boolean,
): Promise<string> {
  if (typeof authorizationId !== 'string' || !AUTHORIZATION_ID.test(authorizationId)) {
    throw new Error('Invalid authorization request');
  }
  if (decision !== 'approve' && decision !== 'deny') throw new Error('Invalid decision');
  if (decision === 'approve' && !hasMembership) throw new Error('No Nexus workspace for this account');

  const options = { skipBrowserRedirect: true };
  const { data, error } = decision === 'approve'
    ? await oauth.approveAuthorization(authorizationId, options)
    : await oauth.denyAuthorization(authorizationId, options);
  if (error || !data?.redirect_url) throw new Error('Authorization could not be completed');
  return data.redirect_url;
}
