import { describe, it, expect } from 'vitest'
import { deriveAuthFromSecuritySchemes, importFromOpenapi } from '@/utils/collection-converter'

const spec = (securitySchemes: Record<string, unknown>, security?: Record<string, string[]>[]) => ({
  openapi: '3.0.1',
  info: { title: 'PromptGen' },
  paths: { '/prompts': { get: { summary: 'List prompts' } } },
  components: { securitySchemes },
  ...(security ? { security } : {}),
})

describe('deriveAuthFromSecuritySchemes', () => {
  it('maps an authorization-code OAuth flow, including its scopes', () => {
    const auth = deriveAuthFromSecuritySchemes(
      spec({
        oauth2: {
          type: 'oauth2',
          flows: {
            authorizationCode: {
              authorizationUrl: 'https://login.example.com/authorize',
              tokenUrl: 'https://login.example.com/token',
              scopes: { 'api://promptgen/access_as_user': 'Access the API' },
            },
          },
        },
      })
    )
    expect(auth).toEqual({
      type: 'oauth2',
      oauth2: {
        grantType: 'authorization_code',
        authUrl: 'https://login.example.com/authorize',
        tokenUrl: 'https://login.example.com/token',
        scope: 'api://promptgen/access_as_user',
        clientId: '',
        usePkce: true,
      },
    })
  })

  it('maps a client-credentials flow', () => {
    const auth = deriveAuthFromSecuritySchemes(
      spec({
        oauth2: {
          type: 'oauth2',
          flows: { clientCredentials: { tokenUrl: 'https://login.example.com/token', scopes: {} } },
        },
      })
    )
    expect(auth?.oauth2?.grantType).toBe('client_credentials')
    expect(auth?.oauth2?.tokenUrl).toBe('https://login.example.com/token')
    expect(auth?.oauth2?.scope).toBeUndefined()
  })

  it('points OpenID Connect schemes at the discovery URL for Auto-fill', () => {
    const auth = deriveAuthFromSecuritySchemes(
      spec({ oidc: { type: 'openIdConnect', openIdConnectUrl: 'https://login.example.com/.well-known/openid-configuration' } })
    )
    expect(auth?.type).toBe('oauth2')
    expect(auth?.oauth2?.discoveryUrl).toBe('https://login.example.com/.well-known/openid-configuration')
  })

  it('maps bearer, basic and API-key schemes', () => {
    expect(deriveAuthFromSecuritySchemes(spec({ b: { type: 'http', scheme: 'bearer' } })))
      .toEqual({ type: 'bearer', token: '' })
    expect(deriveAuthFromSecuritySchemes(spec({ b: { type: 'http', scheme: 'Basic' } })))
      .toEqual({ type: 'basic', username: '', password: '' })
    expect(deriveAuthFromSecuritySchemes(spec({ k: { type: 'apiKey', name: 'X-Api-Key', in: 'header' } })))
      .toEqual({ type: 'api-key', key: 'X-Api-Key', value: '', addTo: 'header' })
    expect(deriveAuthFromSecuritySchemes(spec({ k: { type: 'apiKey', name: 'key', in: 'query' } })))
      .toEqual({ type: 'api-key', key: 'key', value: '', addTo: 'query' })
  })

  it('prefers the scheme the document applies globally', () => {
    const auth = deriveAuthFromSecuritySchemes(
      spec(
        {
          legacyKey: { type: 'apiKey', name: 'X-Api-Key', in: 'header' },
          oauth2: { type: 'oauth2', flows: { clientCredentials: { tokenUrl: 'https://t', scopes: {} } } },
        },
        [{ oauth2: [] }]
      )
    )
    expect(auth?.type).toBe('oauth2')
  })

  it('skips schemes LitePost cannot send and falls through to one it can', () => {
    const auth = deriveAuthFromSecuritySchemes(
      spec({
        mtls: { type: 'mutualTLS' },
        cookie: { type: 'apiKey', name: 'session', in: 'cookie' },
        implicitOnly: { type: 'oauth2', flows: { implicit: { authorizationUrl: 'https://a', scopes: {} } } },
        bearer: { type: 'http', scheme: 'bearer' },
      })
    )
    expect(auth).toEqual({ type: 'bearer', token: '' })
  })

  it('returns nothing for a spec without security schemes', () => {
    expect(deriveAuthFromSecuritySchemes({ openapi: '3.0.0', paths: {} })).toBeUndefined()
    expect(deriveAuthFromSecuritySchemes(null)).toBeUndefined()
  })
})

describe('importFromOpenapi collection auth', () => {
  it('seeds the imported collection with the spec-derived auth', () => {
    const [collection] = importFromOpenapi(
      spec({ b: { type: 'http', scheme: 'bearer' } }),
      'https://api.example.com',
      { baseUrlVariable: 'baseUrl' }
    )
    expect(collection.auth).toEqual({ type: 'bearer', token: '' })
    // Requests still inherit, so the seeded auth is what they send.
    expect(collection.requests[0].authMode).toBe('inherit')
  })

  it('leaves auth unset when the spec declares none', () => {
    const [collection] = importFromOpenapi(
      { openapi: '3.0.0', info: { title: 'Open' }, paths: { '/x': { get: {} } } },
      'https://api.example.com'
    )
    expect(collection.auth).toBeUndefined()
  })
})
