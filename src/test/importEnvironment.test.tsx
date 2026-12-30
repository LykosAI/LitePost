import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CollectionsPanel } from '@/components/CollectionsPanel'
import { OpenapiImportModal } from '@/components/OpenapiImportModal'
import { useCollectionStore } from '@/store/collections'
import { useEnvironmentStore } from '@/store/environments'
import {
  defaultImportEnvironmentTarget,
  suggestEnvironmentName,
  wouldOverwriteVariable,
} from '@/components/openapiImportShared'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

const dev = { id: 'env-dev', name: 'dev', variables: {} as Record<string, string> }
const other = { id: 'env-other', name: 'Other API', variables: { baseUrl: 'https://other.example.com' } }

describe('defaultImportEnvironmentTarget', () => {
  it('uses the active environment when it has room for the variable', () => {
    expect(defaultImportEnvironmentTarget([dev, other], 'env-dev', 'https://api.example.com', 'PromptGen'))
      .toEqual({ kind: 'existing', id: 'env-dev' })
  })

  it('uses the active environment when it already holds the same base URL', () => {
    expect(defaultImportEnvironmentTarget([other], 'env-other', 'https://other.example.com/', 'x'))
      .toEqual({ kind: 'existing', id: 'env-other' })
  })

  it('proposes a new environment rather than overwriting another API\'s base URL', () => {
    expect(defaultImportEnvironmentTarget([dev, other], 'env-other', 'https://api.example.com', 'PromptGen'))
      .toEqual({ kind: 'new', name: 'PromptGen' })
  })

  it('proposes a new environment when none is active', () => {
    expect(defaultImportEnvironmentTarget([dev], null, 'https://api.example.com', 'PromptGen'))
      .toEqual({ kind: 'new', name: 'PromptGen' })
  })
})

describe('suggestEnvironmentName', () => {
  it('prefers the spec title, then the host', () => {
    expect(suggestEnvironmentName('PromptGen', 'https://api.example.com')).toBe('PromptGen')
    expect(suggestEnvironmentName('  ', 'https://api.example.com/v1')).toBe('api.example.com')
    expect(suggestEnvironmentName(undefined, 'not a url')).toBe('New Environment')
  })
})

describe('wouldOverwriteVariable', () => {
  it('reports a differing existing value and ignores trailing-slash noise', () => {
    expect(wouldOverwriteVariable(other, 'https://api.example.com')).toBe('https://other.example.com')
    expect(wouldOverwriteVariable(other, 'https://other.example.com/')).toBeNull()
    expect(wouldOverwriteVariable(dev, 'https://api.example.com')).toBeNull()
    expect(wouldOverwriteVariable(undefined, 'https://api.example.com')).toBeNull()
  })
})

describe('OpenapiImportModal environment target', () => {
  beforeEach(() => {
    useEnvironmentStore.setState({ environments: [], activeEnvironmentId: null })
  })

  it('passes a new environment named after the spec when none exists', () => {
    const onImport = vi.fn()
    render(<OpenapiImportModal open={true} onOpenChange={() => {}} onImport={onImport} />)

    fireEvent.change(screen.getByPlaceholderText(/paste the openapi json/i), {
      target: { value: '{"openapi":"3.0.0","info":{"title":"PromptGen"},"paths":{}}' },
    })
    fireEvent.change(screen.getByPlaceholderText(/enter the base url/i), {
      target: { value: 'https://api.example.com' },
    })
    expect(screen.getByLabelText('New environment name')).toHaveValue('PromptGen')

    fireEvent.click(screen.getByRole('button', { name: /^import$/i }))
    expect(onImport).toHaveBeenCalledWith(
      expect.objectContaining({ openapi: '3.0.0' }),
      'https://api.example.com',
      'baseUrl',
      { kind: 'new', name: 'PromptGen' }
    )
  })

  it('refuses to import into an unnamed new environment', () => {
    const onImport = vi.fn()
    render(<OpenapiImportModal open={true} onOpenChange={() => {}} onImport={onImport} />)

    fireEvent.change(screen.getByPlaceholderText(/paste the openapi json/i), { target: { value: '{"paths":{}}' } })
    fireEvent.change(screen.getByPlaceholderText(/enter the base url/i), { target: { value: 'https://api.example.com' } })
    fireEvent.change(screen.getByLabelText('New environment name'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /^import$/i }))

    expect(screen.getByText(/Name the new environment/)).toBeInTheDocument()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('warns before overwriting another API\'s base URL in an existing environment', () => {
    useEnvironmentStore.setState({ environments: [other], activeEnvironmentId: 'env-other' })
    render(<OpenapiImportModal open={true} onOpenChange={() => {}} onImport={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText(/enter the base url/i), { target: { value: 'https://api.example.com' } })
    // The default steers away from the clash…
    expect(screen.getByLabelText('New environment name')).toBeInTheDocument()

    // …but choosing the existing environment anyway is allowed, with a warning.
    fireEvent.click(screen.getByTestId('import-environment-select'))
    fireEvent.click(screen.getByText(/Other API/))
    expect(screen.getByText(/already has \{\{baseUrl\}\} = https:\/\/other\.example\.com/)).toBeInTheDocument()
  })

  it('omits the environment target when the variable toggle is off', () => {
    const onImport = vi.fn()
    render(<OpenapiImportModal open={true} onOpenChange={() => {}} onImport={onImport} />)

    fireEvent.change(screen.getByPlaceholderText(/paste the openapi json/i), { target: { value: '{"paths":{}}' } })
    fireEvent.change(screen.getByPlaceholderText(/enter the base url/i), { target: { value: 'https://api.example.com' } })
    fireEvent.click(screen.getByTestId('base-url-variable-toggle'))
    expect(screen.queryByTestId('import-environment-select')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^import$/i }))
    expect(onImport).toHaveBeenCalledWith({ paths: {} }, 'https://api.example.com', undefined, undefined)
  })
})

describe('CollectionsPanel OpenAPI import end to end', () => {
  const SPEC = JSON.stringify({
    openapi: '3.0.0',
    info: { title: 'PromptGen' },
    paths: { '/prompts': { get: { summary: 'List prompts' } } },
    components: {
      securitySchemes: {
        oauth2: {
          type: 'oauth2',
          flows: {
            authorizationCode: {
              authorizationUrl: 'https://login.example.com/authorize',
              tokenUrl: 'https://login.example.com/token',
              scopes: { 'api://promptgen/.default': '' },
            },
          },
        },
      },
    },
  })

  beforeEach(() => {
    vi.clearAllMocks()
    useCollectionStore.setState({ collections: [] })
    useEnvironmentStore.setState({ environments: [], activeEnvironmentId: null })
  })

  const pasteAndImport = async () => {
    const user = userEvent.setup()
    render(<CollectionsPanel open={true} onOpenChange={() => {}} onRequestSelect={() => {}} />)
    await user.click(screen.getByRole('button', { name: /import/i }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /paste json/i }))
    fireEvent.change(await screen.findByPlaceholderText(/paste the openapi json/i), { target: { value: SPEC } })
    fireEvent.change(screen.getByPlaceholderText(/enter the base url/i), { target: { value: 'https://api.promptgen.dev' } })
    fireEvent.click(screen.getByRole('button', { name: /^import$/i }))
  }

  it('creates, links and activates an environment holding {{baseUrl}} in one step', async () => {
    await pasteAndImport()

    await waitFor(() => expect(useCollectionStore.getState().collections).toHaveLength(1))
    const { environments, activeEnvironmentId } = useEnvironmentStore.getState()
    expect(environments).toHaveLength(1)
    expect(environments[0].name).toBe('PromptGen')
    expect(environments[0].variables.baseUrl).toBe('https://api.promptgen.dev')
    expect(activeEnvironmentId).toBe(environments[0].id)

    const [collection] = useCollectionStore.getState().collections
    expect(collection.environmentId).toBe(environments[0].id)
    expect(collection.requests[0].url).toBe('{{baseUrl}}/prompts')
  })

  it('pre-fills the collection auth from the spec and says so', async () => {
    await pasteAndImport()

    await waitFor(() => expect(useCollectionStore.getState().collections).toHaveLength(1))
    const [collection] = useCollectionStore.getState().collections
    expect(collection.auth?.type).toBe('oauth2')
    expect(collection.auth?.oauth2?.scope).toBe('api://promptgen/.default')
    expect(collection.auth?.oauth2?.clientId).toBe('')

    expect(toast.success).toHaveBeenCalledWith(
      expect.stringMatching(/created environment "PromptGen".*OAuth 2\.0 pre-filled from the spec — add your client ID/)
    )

    // The card opens with the auth editor showing, so the client-id field is in view.
    expect(await screen.findByPlaceholderText('Client ID')).toBeInTheDocument()
  })

  it('writes {{baseUrl}} into the active environment when it is free to take it', async () => {
    useEnvironmentStore.setState({ environments: [{ ...dev, variables: {} }], activeEnvironmentId: 'env-dev' })
    await pasteAndImport()

    await waitFor(() => expect(useCollectionStore.getState().collections).toHaveLength(1))
    const { environments } = useEnvironmentStore.getState()
    expect(environments).toHaveLength(1)
    expect(environments[0].variables.baseUrl).toBe('https://api.promptgen.dev')
    expect(useCollectionStore.getState().collections[0].environmentId).toBe('env-dev')
  })
})
