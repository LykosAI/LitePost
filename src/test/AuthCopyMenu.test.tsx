import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthConfigurator } from '@/components/AuthConfigurator'
import { useCollectionStore } from '@/store/collections'
import { AuthConfig, Collection } from '@/types'
import { toast } from 'sonner'

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

const oauth: AuthConfig = {
  type: 'oauth2',
  oauth2: {
    grantType: 'authorization_code',
    discoveryUrl: 'https://login.example.com',
    authUrl: 'https://login.example.com/authorize',
    tokenUrl: 'https://login.example.com/token',
    clientId: 'shared-client-id',
    scope: 'api://other/.default',
    usePkce: true,
    accessToken: 'live-token',
    refreshToken: 'refresh',
    tokenType: 'Bearer',
    expiresAt: Date.now() + 60_000,
  },
}

const collection = (id: string, name: string, auth?: AuthConfig): Collection => ({ id, name, requests: [], auth })

describe('AuthConfigurator copy-from menu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useCollectionStore.setState({ collections: [] })
  })

  it('is hidden when no other collection has auth to copy', () => {
    useCollectionStore.setState({
      collections: [collection('c1', 'Mine', oauth), collection('c2', 'Bare'), collection('c3', 'None', { type: 'none' })],
    })
    render(<AuthConfigurator auth={{ type: 'none' }} onAuthChange={vi.fn()} flowKey="collection:c1" />)
    expect(screen.queryByRole('button', { name: /copy auth from another collection/i })).not.toBeInTheDocument()
  })

  it('copies another collection\'s config without its token state', async () => {
    useCollectionStore.setState({
      collections: [collection('c1', 'PromptGen'), collection('c2', 'Other API', oauth)],
    })
    const onAuthChange = vi.fn()
    const user = userEvent.setup()
    render(<AuthConfigurator auth={{ type: 'none' }} onAuthChange={onAuthChange} flowKey="collection:c1" />)

    await user.click(screen.getByRole('button', { name: /copy auth from another collection/i }))
    const item = await screen.findByRole('menuitem', { name: /Other API/ })
    expect(item).toHaveTextContent('client shared-client-id')
    fireEvent.click(item)

    expect(onAuthChange).toHaveBeenCalledWith({
      type: 'oauth2',
      oauth2: {
        grantType: 'authorization_code',
        discoveryUrl: 'https://login.example.com',
        authUrl: 'https://login.example.com/authorize',
        tokenUrl: 'https://login.example.com/token',
        clientId: 'shared-client-id',
        scope: 'api://other/.default',
        usePkce: true,
      },
    })
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Copied OAuth 2\.0 from Other API.*new token/))
  })

  it('does not offer the collection being edited as a source of itself', async () => {
    useCollectionStore.setState({
      collections: [collection('c1', 'PromptGen', oauth), collection('c2', 'Other API', { type: 'bearer', token: 't' })],
    })
    const user = userEvent.setup()
    render(<AuthConfigurator auth={oauth} onAuthChange={vi.fn()} flowKey="collection:c1" />)

    await user.click(screen.getByRole('button', { name: /copy auth from another collection/i }))
    expect(await screen.findByRole('menuitem', { name: /Other API/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /PromptGen/ })).not.toBeInTheDocument()
  })

  it('is available on a request tab too, listing every collection with auth', async () => {
    useCollectionStore.setState({ collections: [collection('c1', 'PromptGen', oauth)] })
    const onAuthChange = vi.fn()
    const user = userEvent.setup()
    render(<AuthConfigurator auth={{ type: 'none' }} onAuthChange={onAuthChange} flowKey="tab-1" />)

    await user.click(screen.getByRole('button', { name: /copy auth from another collection/i }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /PromptGen/ }))
    expect(onAuthChange).toHaveBeenCalledWith(expect.objectContaining({ type: 'oauth2' }))
  })
})
