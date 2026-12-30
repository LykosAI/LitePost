import { AuthConfig, Collection, SavedRequest } from '@/types'

const NO_AUTH: AuthConfig = { type: 'none' }

/**
 * Work out which auth a saved request actually sends.
 *
 * The motivating case is an OpenAPI import: it produces dozens of requests that
 * all hit the same API behind the same OAuth app, and configuring each one by
 * hand is not a reasonable thing to ask of anyone.
 *
 * `authMode` is optional because collections predate it. When it is absent the
 * request's own auth wins if it has any — that is precisely how these requests
 * behaved before collection-level auth existed, so nothing already saved
 * changes behaviour. Only a request that had nothing to send (`type: 'none'`)
 * falls through to the collection, where inheriting can lose nothing.
 */
export function resolveRequestAuth(
  request: Pick<SavedRequest, 'auth' | 'authMode'>,
  collection?: Pick<Collection, 'auth'>
): AuthConfig {
  if (request.authMode === 'override') {
    return request.auth ?? NO_AUTH
  }
  if (request.authMode === 'inherit') {
    return collection?.auth ?? NO_AUTH
  }

  // Not recorded: preserve the pre-existing behaviour.
  if (request.auth && request.auth.type !== 'none') {
    return request.auth
  }
  return collection?.auth ?? request.auth ?? NO_AUTH
}


const AUTH_TYPE_LABELS: Record<AuthConfig['type'], string> = {
  none: 'None',
  basic: 'Basic Auth',
  bearer: 'Bearer Token',
  'api-key': 'API Key',
  oauth2: 'OAuth 2.0',
}

/**
 * One-line description of an auth config, for lists and summaries:
 * "OAuth 2.0 · token held", "API Key", "None".
 */
export function authSummary(auth?: AuthConfig): string {
  if (!auth || auth.type === 'none') return AUTH_TYPE_LABELS.none
  if (auth.type === 'oauth2') {
    return auth.oauth2?.accessToken ? 'OAuth 2.0 · token held' : 'OAuth 2.0 · no token yet'
  }
  return AUTH_TYPE_LABELS[auth.type] ?? auth.type
}

/**
 * Copy an auth config so it can be reused by another collection or request.
 *
 * Token state is deliberately dropped. A token is minted for the source's
 * scope and audience; carrying it across looks like "token held" and then
 * answers 401 if the target API differs. The configuration — endpoints, client
 * id, secret, scope — is what people actually retype, so that is what travels.
 */
export function cloneAuthForReuse(auth: AuthConfig): AuthConfig {
  if (auth.type !== 'oauth2' || !auth.oauth2) {
    return { ...auth }
  }
  const {
    accessToken: _accessToken,
    refreshToken: _refreshToken,
    tokenType: _tokenType,
    expiresAt: _expiresAt,
    ...config
  } = auth.oauth2
  return { ...auth, oauth2: { ...config } }
}
