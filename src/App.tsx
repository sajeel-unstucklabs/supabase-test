import { useEffect, useState } from 'react'
import './App.css'
import {
  initiateOAuthFlow,
  exchangeCodeForTokens,
  clearTokens,
  createProjectAndGetCredentials,
  getStoredCredentials,
  getOrganizations,
  type DatabaseCredentials,
} from './services/supabaseService'
import { CredentialsDisplay } from './components/CredentialsDisplay'

type AppState =
  | 'idle'           // Not connected
  | 'authing'        // In OAuth flow
  | 'creating'       // Creating project
  | 'success'        // Got credentials ready
  | 'error'          // Error occurred

function App() {
  const [state, setState] = useState<AppState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<DatabaseCredentials | null>(null)

  // Check for existing credentials on mount
  useEffect(() => {
    const stored = getStoredCredentials()
    if (stored) {
      setCredentials(stored)
      setState('success')
    }

    // Check if we just returned from OAuth callback
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')

    if (code) {
      // Clear URL params immediately to prevent duplicate processing
      window.history.replaceState({}, '', window.location.pathname)
      // Start the automated flow
      handleOAuthComplete(code)
    }
  }, [])

  // Complete OAuth flow and create project automatically
  const handleOAuthComplete = async (code: string) => {
    console.log('[App] OAuth complete! Starting automated setup...')
    setState('authing')

    try {
      // Step 1: Exchange code for tokens
      console.log('[App] Exchanging authorization code...')
      await exchangeCodeForTokens(code)

      // Step 2: Get organizations
      console.log('[App] Fetching organizations...')
      const orgs = await getOrganizations()
      console.log('[App] Found', orgs.length, 'organizations')

      if (orgs.length === 0) {
        throw new Error('No organizations found. Please create an organization in your Supabase dashboard first.')
      }

      // Use first organization
      const orgSlug = orgs[0].slug
      console.log('[App] Using organization:', orgSlug)

      // Step 3: Create project automatically
      await createProjectAutomatically(orgSlug)

    } catch (err) {
      console.error('[App] OAuth flow error:', err)
      setError(err instanceof Error ? err.message : 'Failed to complete OAuth flow')
      setState('error')
    }
  }

  // Create project with auto-generated credentials
  const createProjectAutomatically = async (orgSlug: string) => {
    console.log('[App] Starting automated project creation...')

    // Auto-generate project name
    const projectName = `summon-${Date.now()}`
    console.log('[App] Project name:', projectName)

    // Auto-generate password
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*'
    const array = new Uint8Array(32)
    crypto.getRandomValues(array)
    const dbPassword = Array.from(array, byte => chars[byte % chars.length]).join('')
    console.log('[App] Generated password')

    setState('creating')

    try {
      const creds = await createProjectAndGetCredentials({
        name: projectName,
        organizationSlug: orgSlug,
        dbPassword,
        region: 'us-east-1',
      })

      setCredentials(creds)
      setState('success')
    } catch (err) {
      console.error('[App] Project creation error:', err)
      setError(err instanceof Error ? err.message : 'Failed to create project')
      setState('error')
    }
  }

  // Handle OAuth login
  const handleConnect = async () => {
    setState('authing')
    try {
      await initiateOAuthFlow()
    } catch (err) {
      console.error('Initiate OAuth error:', err)
      setError(err instanceof Error ? err.message : 'Failed to start OAuth flow')
      setState('error')
    }
  }

  // Handle logout/disconnect
  const handleDisconnect = () => {
    clearTokens()
    setCredentials(null)
    setState('idle')
    setError(null)
  }

  // Render different states
  const renderContent = () => {
    switch (state) {
      case 'idle':
        return (
          <div className="connect-container">
            <div className="connect-card">
              <h1>Summon Database</h1>
              <p>
                Click the button below to automatically create a new Supabase database
                with auto-generated credentials.
              </p>
              <div className="info-box">
                <p><strong>⚡ What happens:</strong></p>
                <ul>
                  <li>You'll be redirected to Supabase for OAuth login</li>
                  <li>Grant permission to access your account</li>
                  <li>We'll automatically create a new database project</li>
                  <li>Credentials will be ready to copy to your project</li>
                </ul>
              </div>
              <button
                className="connect-button"
                onClick={handleConnect}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                Summon Database
              </button>
              <p className="note">
                <strong>Requires:</strong> At least one organization in your Supabase account.
              </p>
            </div>
          </div>
        )

      case 'authing':
        return (
          <div className="loading-container">
            <div className="spinner"></div>
            <p>Connecting to Supabase...</p>
          </div>
        )

      case 'creating':
        return (
          <div className="loading-container">
            <div className="spinner"></div>
            <p>Creating your database...</p>
            <p className="sub-text">This may take a few minutes</p>
            <p className="sub-text">Check console for detailed progress</p>
          </div>
        )

      case 'success':
        return credentials ? (
          <div>
            <div className="success-header">
              <h1>✅ Database Ready!</h1>
              <button
                className="new-project-button"
                onClick={handleDisconnect}
              >
                ← Start Over
              </button>
            </div>
            <CredentialsDisplay credentials={credentials} />
          </div>
        ) : null

      case 'error':
        return (
          <div className="error-container">
            <div className="error-card">
              <h1>❌ Something went wrong</h1>
              <p>{error}</p>
              <div className="error-actions">
                <button className="retry-button" onClick={handleConnect}>
                  Try Again
                </button>
                <button className="disconnect-button" onClick={handleDisconnect}>
                  Start Over
                </button>
              </div>
            </div>
          </div>
        )

      default:
        return null
    }

    return null
  }

  return (
    <div className="App">
      <main>
        {renderContent()}
      </main>
    </div>
  )
}

export default App
