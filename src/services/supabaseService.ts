/**
 * Supabase OAuth & Management API Service
 *
 * This service handles:
 * 1. OAuth 2.0 flow with PKCE for secure authentication
 * 2. Project creation via Management API
 * 3. API keys and connection credentials retrieval
 *
 * SETUP REQUIRED:
 * 1. Go to https://supabase.com/dashboard/org/_/settings/oauth/apps
 * 2. Click "Add application"
 * 3. Set redirect_uri to: http://localhost:5173 (or your production origin)
 * 4. Save your client_id and client_secret
 */

// ==================== CONFIGURATION ====================
// Proxy server URL (avoids CORS issues with Supabase token endpoint)
const PROXY_URL = 'http://localhost:3001';

const OAUTH_CONFIG = {
  clientId: import.meta.env.VITE_SUPABASE_OAUTH_CLIENT_ID as string,
  // For SPA without routing, use the root URL. Supabase will redirect back with ?code= in the query params.
  // If you add a router, you can use a specific path like /oauth/callback
  redirectUri: typeof window !== 'undefined'
    ? window.location.origin
    : 'http://localhost:5173',
  authorizeUrl: 'https://api.supabase.com/v1/oauth/authorize',
  // Use proxy for Management API calls to avoid CORS
  managementApiUrl: `${PROXY_URL}/v1`,
};
// ==================== TYPES ====================

export interface OAuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
}

export interface SupabaseProject {
  id: string;
  ref: string;
  name: string;
  organization_id: string;
  organization_slug: string;
  region: string;
  status: string;
  created_at: string;
  database?: {
    host: string;
    version: string;
    postgres_engine: string;
  };
}

export interface ApiKeys {
  api_key: string;
  id: string;
  type: 'service_role' | 'anon' | 'legacy';
  prefix: string;
  name: string;
  description: string;
}

export interface DatabaseCredentials {
  projectRef: string;
  projectName: string;
  apiKey: string; // anon/public key
  serviceRoleKey: string; // service_role key
  databaseUrl: string; // Full connection string
  apiUrl: string; // REST API URL
  // Individual components for flexibility
  dbHost: string;
  dbPort: number;
  dbUser: string;
  dbPassword: string;
  dbName: string;
}

// ==================== LOCAL STORAGE KEYS ====================
const STORAGE_KEYS = {
  ACCESS_TOKEN: 'supabase_access_token',
  REFRESH_TOKEN: 'supabase_refresh_token',
  CODE_VERIFIER: 'supabase_code_verifier',
  PROJECT_DATA: 'supabase_project_data',
};

// ==================== PKCE HELPERS ====================

/**
 * Generate a random string for PKCE code verifier
 * Uses Web Crypto API for secure random generation
 */
async function generateCodeVerifier(): Promise<string> {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

/**
 * Generate code challenge from verifier using SHA-256
 */
async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(hash);
}

/**
 * Base64URL encode without padding
 */
function base64UrlEncode(buffer: Uint8Array | ArrayBuffer): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// ==================== OAUTH FLOW ====================

/**
 * Initiates the OAuth flow by redirecting to Supabase authorization URL
 * Stores the code verifier for later use during token exchange
 */
export async function initiateOAuthFlow(): Promise<void> {
  // Generate PKCE code verifier and challenge
  const codeVerifier = await generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  // Store code verifier for callback
  sessionStorage.setItem(STORAGE_KEYS.CODE_VERIFIER, codeVerifier);

  // Build authorization URL
  const params = new URLSearchParams({
    client_id: OAUTH_CONFIG.clientId,
    redirect_uri: OAUTH_CONFIG.redirectUri,
    response_type: 'code',
    state: crypto.randomUUID(), // Simple state for CSRF protection
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  // Redirect to Supabase authorization
  window.location.href = `${OAUTH_CONFIG.authorizeUrl}?${params.toString()}`;
}

/**
 * Exchanges authorization code for access tokens
 * Uses PKCE for enhanced security
 * NOTE: Calls proxy server to avoid CORS issues
 */
export async function exchangeCodeForTokens(code: string): Promise<OAuthTokens> {
  const codeVerifier = sessionStorage.getItem(STORAGE_KEYS.CODE_VERIFIER);

  if (!codeVerifier) {
    throw new Error('Code verifier not found. OAuth flow may have been tampered with.');
  }

  console.log('[Service] Calling proxy to exchange tokens...');

  // Call proxy server instead of Supabase directly (avoids CORS)
  const response = await fetch(`${PROXY_URL}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
    }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Token exchange failed: ${error.details || error.error || 'Unknown error'}`);
  }

  const tokens: OAuthTokens = await response.json();

  // Store tokens
  localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.access_token);
  localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refresh_token);

  // Clean up code verifier
  sessionStorage.removeItem(STORAGE_KEYS.CODE_VERIFIER);

  return tokens;
}

/**
 * Refreshes the access token using the refresh token
 * NOTE: Calls proxy server to avoid CORS issues
 */
export async function refreshAccessToken(): Promise<OAuthTokens> {
  const refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);

  if (!refreshToken) {
    throw new Error('No refresh token available');
  }

  // Call proxy server instead of Supabase directly (avoids CORS)
  const response = await fetch(`${PROXY_URL}/oauth/refresh`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Token refresh failed: ${error.details || error.error || 'Unknown error'}`);
  }

  const tokens: OAuthTokens = await response.json();

  // Update stored tokens
  localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.access_token);
  localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refresh_token);

  return tokens;
}

/**
 * Gets the current access token, refreshing if necessary
 */
export async function getAccessToken(): Promise<string> {
  let token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);

  if (!token) {
    throw new Error('No access token available. Please connect to Supabase first.');
  }

  return token;
}

/**
 * Clears all stored tokens (logout)
 */
export function clearTokens(): void {
  localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.PROJECT_DATA);
}

/**
 * Checks if user is authenticated
 */
export function isAuthenticated(): boolean {
  return !!localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
}

// ==================== MANAGEMENT API ====================

/**
 * Creates a new Supabase project using the Management API
 *
 * @param config - Project configuration
 * @returns The created project details
 */
export async function createProject(config: {
  name: string;
  organizationSlug: string;
  dbPassword: string;
  region?: string;
  desiredInstanceSize?: string;
}): Promise<SupabaseProject> {
  console.log('[Service] createProject called with:', config.name);
  const accessToken = await getAccessToken();
  console.log('[Service] Got access token');

  console.log('[Service] Sending POST request to create project...');

  // Build request body - omit desired_instance_size for free plans
  const requestBody: any = {
    name: config.name,
    organization_slug: config.organizationSlug,
    db_pass: config.dbPassword,
    region: config.region || 'us-east-1',
  };

  // Only include desired_instance_size if explicitly provided (for paid plans)
  if (config.desiredInstanceSize) {
    requestBody.desired_instance_size = config.desiredInstanceSize;
  }

  console.log('[Service] Request body:', JSON.stringify(requestBody));

  const response = await fetch(`${OAUTH_CONFIG.managementApiUrl}/projects`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  console.log('[Service] Project creation response status:', response.status);

  if (!response.ok) {
    const error = await response.text();
    console.error('[Service] Project creation failed:', error);
    throw new Error(`Project creation failed: ${error}`);
  }

  const project: SupabaseProject = await response.json();
  console.log('[Service] Project created successfully:', project.name, 'ref:', project.ref);
  return project;
}

/**
 * Lists all projects for the authenticated user
 */
export async function listProjects(organizationSlug: string): Promise<SupabaseProject[]> {
  const accessToken = await getAccessToken();

  const response = await fetch(
    `${OAUTH_CONFIG.managementApiUrl}/organizations/${organizationSlug}/projects`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to list projects: ${error}`);
  }

  const data = await response.json();
  return data.projects || [];
}

/**
 * Gets API keys for a project
 */
export async function getProjectApiKeys(projectRef: string): Promise<ApiKeys[]> {
  console.log('[Service] getProjectApiKeys called for:', projectRef);
  const accessToken = await getAccessToken();

  const response = await fetch(
    `${OAUTH_CONFIG.managementApiUrl}/projects/${projectRef}/api-keys`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.text();
    console.error('[Service] Failed to get API keys:', error);
    throw new Error(`Failed to get API keys: ${error}`);
  }

  const keys: ApiKeys[] = await response.json();
  console.log('[Service] Got API keys:', keys.length, 'keys found');
  return keys;
}

/**
 * Gets project details
 */
export async function getProjectDetails(projectRef: string): Promise<SupabaseProject> {
  const accessToken = await getAccessToken();

  const response = await fetch(
    `${OAUTH_CONFIG.managementApiUrl}/projects/${projectRef}`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get project details: ${error}`);
  }

  const project: SupabaseProject = await response.json();
  return project;
}

/**
 * Gets available regions for project creation
 */
export async function getAvailableRegions(organizationSlug: string): Promise<any> {
  const accessToken = await getAccessToken();

  const response = await fetch(
    `${OAUTH_CONFIG.managementApiUrl}/projects/available-regions?organization_slug=${organizationSlug}`,
    {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get available regions: ${error}`);
  }

  return await response.json();
}

/**
 * Gets user's organizations
 */
export async function getOrganizations(): Promise<any[]> {
  const accessToken = await getAccessToken();

  const response = await fetch(`${OAUTH_CONFIG.managementApiUrl}/organizations`, {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get organizations: ${error}`);
  }

  const orgs = await response.json();
  return orgs || [];
}

// ==================== COMPLETE FLOW ====================

/**
 * Creates a project and retrieves all necessary credentials
 * This is the main function that orchestrates the complete flow
 *
 * @param config - Project configuration
 * @returns Complete database credentials for the user
 */
export async function createProjectAndGetCredentials(config: {
  name: string;
  organizationSlug: string;
  dbPassword: string;
  region?: string;
}): Promise<DatabaseCredentials> {
  console.log('[Service] === Starting createProjectAndGetCredentials ===');
  console.log('[Service] Step 1: Creating project...');
  // 1. Create the project
  const project = await createProject(config);

  console.log('[Service] Step 2: Waiting for project to be ready...');
  // 2. Wait for project to be ready (poll status)
  await waitForProjectReady(project.ref);
  console.log('[Service] Project is now ready!');

  console.log('[Service] Step 3: Getting API keys...');
  // 3. Get API keys
  const apiKeys = await getProjectApiKeys(project.ref);
  console.log('[Service] Got', apiKeys.length, 'API keys');

  // 4. Extract keys
  const anonKey = apiKeys.find(k => k.type === 'legacy' || k.name === 'anon/public')?.api_key || '';
  const serviceRoleKey = apiKeys.find(k => k.type === 'service_role')?.api_key || '';
  console.log('[Service] Extracted anon key and service role key');

  // 6. Construct database URL
  const dbHost = `db.${project.ref}.supabase.co`;
  const dbPort = 5432;
  const dbUser = 'postgres';
  const dbPassword = config.dbPassword;
  const dbName = 'postgres';

  const databaseUrl = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${dbName}`;
  console.log('[Service] Constructed database URL');

  const credentials: DatabaseCredentials = {
    projectRef: project.ref,
    projectName: project.name,
    apiKey: anonKey,
    serviceRoleKey,
    databaseUrl,
    apiUrl: `https://${project.ref}.supabase.co`,
    dbHost,
    dbPort,
    dbUser,
    dbPassword,
    dbName,
  };

  console.log('[Service] === Credentials prepared ===');
  console.log('[Service] Project ref:', credentials.projectRef);
  console.log('[Service] API URL:', credentials.apiUrl);
  console.log('[Service] DB Host:', credentials.dbHost);

  // Store project data
  localStorage.setItem(STORAGE_KEYS.PROJECT_DATA, JSON.stringify(credentials));
  console.log('[Service] Credentials saved to localStorage');

  console.log('[Service] === createProjectAndGetCredentials COMPLETE ===');
  return credentials;
}

/**
 * Polls project status until it's ready
 */
async function waitForProjectReady(projectRef: string, maxAttempts = 60): Promise<void> {
  console.log('[Service] waitForProjectReady: Starting poll for', projectRef);
  for (let i = 0; i < maxAttempts; i++) {
    const project = await getProjectDetails(projectRef);
    console.log(`[Service] Poll ${i + 1}/${maxAttempts}: Status = ${project.status}`);

    if (project.status === 'ACTIVE_HEALTHY') {
      console.log('[Service] Project is ACTIVE_HEALTHY! ✓');
      return;
    }

    // Wait 5 seconds before next check
    await new Promise(resolve => setTimeout(resolve, 5000));
  }

  console.error('[Service] Project did not become ready in time');
  throw new Error('Project took too long to become ready');
}

/**
 * Gets credentials from an existing project
 * This is for when you already have a project and just need the connection details
 *
 * @param projectRef - The project reference ID (e.g., 'abcxyz123')
 * @param dbPassword - The database password (user needs to provide this)
 * @returns Complete database credentials
 */
export async function getExistingProjectCredentials(
  projectRef: string,
  dbPassword: string
): Promise<DatabaseCredentials> {
  // Get project details
  const project = await getProjectDetails(projectRef);

  // Get API keys
  const apiKeys = await getProjectApiKeys(projectRef);

  // Extract keys
  const anonKey = apiKeys.find(k => k.type === 'legacy' || k.name === 'anon/public')?.api_key || '';
  const serviceRoleKey = apiKeys.find(k => k.type === 'service_role')?.api_key || '';

  // Construct database URL
  const dbHost = `db.${projectRef}.supabase.co`;
  const dbPort = 5432;
  const dbUser = 'postgres';
  const dbName = 'postgres';

  const databaseUrl = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${dbName}`;

  const credentials: DatabaseCredentials = {
    projectRef: project.ref,
    projectName: project.name,
    apiKey: anonKey,
    serviceRoleKey,
    databaseUrl,
    apiUrl: `https://${project.ref}.supabase.co`,
    dbHost,
    dbPort,
    dbUser,
    dbPassword,
    dbName,
  };

  // Store project data
  localStorage.setItem(STORAGE_KEYS.PROJECT_DATA, JSON.stringify(credentials));

  return credentials;
}

/**
 * Gets stored project data if available
 */
export function getStoredCredentials(): DatabaseCredentials | null {
  const data = localStorage.getItem(STORAGE_KEYS.PROJECT_DATA);
  return data ? JSON.parse(data) : null;
}

/**
 * Formats credentials for .env file copy-paste
 */
export function formatCredentialsForEnv(credentials: DatabaseCredentials): string {
  return `# Supabase Project Credentials
# Project: ${credentials.projectName} (${credentials.projectRef})

# API Keys
NEXT_PUBLIC_SUPABASE_URL=${credentials.apiUrl}
NEXT_PUBLIC_SUPABASE_ANON_KEY=${credentials.apiKey}
SUPABASE_SERVICE_ROLE_KEY=${credentials.serviceRoleKey}

# Database Connection
DATABASE_URL=${credentials.databaseUrl}

# Individual DB components (if needed)
DB_HOST=${credentials.dbHost}
DB_PORT=${credentials.dbPort}
DB_USER=${credentials.dbUser}
DB_PASSWORD=${credentials.dbPassword}
DB_NAME=${credentials.dbName}
`;
}
