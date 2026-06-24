/**
 * Supabase API Proxy Server
 *
 * This server handles:
 * 1. OAuth token exchange (to avoid CORS issues)
 * 2. All Management API calls (to avoid CORS issues)
 *
 * Run with: node server/proxy-server.js
 */

import express from 'express'
import cors from 'cors'

const app = express()
const PORT = 3001

// Enable CORS for frontend
app.use(cors({
  origin: ['http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174'],
  credentials: true
}))

app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// OAuth credentials
const OAUTH_CONFIG = {
  clientId: '2b1f3d9b-098c-4e58-baee-e571faad2dae',
  clientSecret: 'sba_3315e83aee7279c5ca8ebc7af002c19b7dea3a60',
  redirectUri: 'http://localhost:5173',
}

/**
 * POST /oauth/token
 * Exchanges authorization code for access tokens
 */
app.post('/oauth/token', async (req, res) => {
  try {
    console.log('[Proxy] Request body:', req.body)
    const { code, code_verifier } = req.body

    if (!code) {
      return res.status(400).json({ error: 'Missing authorization code' })
    }

    console.log('[Proxy] Exchanging code for tokens...')

    const basicAuth = btoa(OAUTH_CONFIG.clientId + ':' + OAUTH_CONFIG.clientSecret)
    const response = await fetch('https://api.supabase.com/v1/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
        'Authorization': 'Basic ' + basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: OAUTH_CONFIG.redirectUri,
        code_verifier,
      }),
    })

    const responseText = await response.text()
    console.log('[Proxy] Supabase response status:', response)

    if (!response.ok) {
      console.log('[Proxy] Error response:', responseText)
      return res.status(response.status).json({
        error: 'Token exchange failed',
        details: responseText
      })
    }

    const tokens = JSON.parse(responseText)
    console.log('[Proxy] Tokens received successfully')

    res.json(tokens)
  } catch (error) {
    console.error('[Proxy] Error:', error)
    res.status(500).json({
      error: 'Internal server error',
      message: error.message
    })
  }
})

app.get('/connect-supabase/oauth2/callback', async (req, res) => {
  // Make sure the codeVerifier is present for the user's session.
  const codeVerifier = req.state.session.get('codeVerifier')
  if (!codeVerifier) {
    return res.status(400).json({ error: 'No codeVerifier!' })
  }
  // Exchange the authorization code for an access token.
  const tokens = await fetch('https://api.supabase.com/v1/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      Authorization: `Basic ${btoa(`${config.clientId}:${config.clientSecret}`)}`,
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: req.query.code || '',
      redirect_uri: OAUTH_CONFIG.redirectUri,
      code_verifier: codeVerifier,
    }),
  }).then((res) => res.json())
  console.log('tokens', tokens)
  // Store the tokens in your DB for future use.
  ctx.response.body = 'Success'
})


/**
 * POST /oauth/refresh
 * Refreshes access token using refresh token
 */
app.post('/oauth/refresh', async (req, res) => {
  try {
    const { refresh_token } = req.body

    if (!refresh_token) {
      return res.status(400).json({ error: 'Missing refresh token' })
    }

    const basicAuth = btoa(OAUTH_CONFIG.clientId + ':' + OAUTH_CONFIG.clientSecret)
    const response = await fetch('https://api.supabase.com/v1/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
        'Authorization': 'Basic ' + basicAuth,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      return res.status(response.status).json({
        error: 'Token refresh failed',
        details: errorText
      })
    }

    const tokens = await response.json()
    res.json(tokens)
  } catch (error) {
    console.error('[Proxy] Refresh error:', error)
    res.status(500).json({ error: 'Internal server error' })
  }
})

/**
 * Generic proxy for all Management API calls
 * Routes: /v1/* -> https://api.supabase.com/v1/*
 */
app.use('/v1', (req, res) => {
  const authHeader = req.headers.authorization

  console.log('[Proxy] ' + req.method + ' ' + req.path)
  if (req.method !== 'GET') {
    console.log('[Proxy] Request body:', JSON.stringify(req.body).substring(0, 200))
  }

  const queryString = new URLSearchParams(req.query).toString()
  const url = 'https://api.supabase.com/v1' + req.path + (queryString ? '?' + queryString : '')

  fetch(url, {
    method: req.method,
    headers: {
      'Authorization': authHeader || '',
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: req.method !== 'GET' ? JSON.stringify(req.body) : undefined,
  })
    .then(async (response) => {
      const data = await response.json()
      console.log('[Proxy] Response status:', response.status)
      if (!response.ok) {
        console.error('[Proxy] Error response:', JSON.stringify(data))
      }
      res.status(response.status).json(data)
    })
    .catch((error) => {
      console.error('[Proxy] Management API error:', error)
      res.status(500).json({ error: 'Proxy error', message: error.message })
    })
})

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Start server
app.listen(PORT, () => {
  console.log('')
  console.log('╔════════════════════════════════════════════════════════════╗')
  console.log('║  Supabase API Proxy Server                                  ║')
  console.log('╠════════════════════════════════════════════════════════════╣')
  console.log('║  Server running on http://localhost:' + PORT + '              ║')
  console.log('║  Frontend URL: http://localhost:5173                    ║')
  console.log('║                                                            ║')
  console.log('║  Endpoints:                                                ║')
  console.log('║    POST /oauth/token    - Exchange code for tokens        ║')
  console.log('║    POST /oauth/refresh  - Refresh access token            ║')
  console.log('║    /v1/*              - Proxy Management API calls        ║')
  console.log('║    GET  /health         - Health check                    ║')
  console.log('╚════════════════════════════════════════════════════════════╝')
  console.log('')
})
