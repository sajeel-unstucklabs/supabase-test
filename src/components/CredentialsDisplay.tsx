import { useState } from 'react';
import { type DatabaseCredentials, formatCredentialsForEnv } from '../services/supabaseService';
import './CredentialsDisplay.css';

interface CredentialsDisplayProps {
  credentials: DatabaseCredentials;
}

export function CredentialsDisplay({ credentials }: CredentialsDisplayProps) {
  const [copied, setCopied] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const envContent = formatCredentialsForEnv(credentials);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(envContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyIndividual = async (value: string) => {
    await navigator.clipboard.writeText(value);
    // Could add individual toast notification here
  };

  return (
    <div className="credentials-display">
      <h2>🎉 Database Ready!</h2>
      <p className="subtitle">
        Your Supabase project <strong>{credentials.projectName}</strong> is ready to use.
      </p>

      <div className="env-section">
        <div className="env-header">
          <h3>.env Configuration</h3>
          <button
            className="copy-button primary"
            onClick={handleCopy}
          >
            {copied ? '✓ Copied!' : '📋 Copy All'}
          </button>
        </div>

        <pre className="env-content">
          <code>{envContent}</code>
        </pre>
      </div>

      <div className="credentials-grid">
        <CredentialItem
          label="Project Ref"
          value={credentials.projectRef}
          onCopy={() => copyIndividual(credentials.projectRef)}
        />

        <CredentialItem
          label="API URL"
          value={credentials.apiUrl}
          onCopy={() => copyIndividual(credentials.apiUrl)}
        />

        <CredentialItem
          label="Anon Key"
          value={credentials.apiKey}
          onCopy={() => copyIndividual(credentials.apiKey)}
          mask
        />

        <CredentialItem
          label="Service Role Key"
          value={credentials.serviceRoleKey}
          onCopy={() => copyIndividual(credentials.serviceRoleKey)}
          mask
        />

        <CredentialItem
          label="Database URL"
          value={credentials.databaseUrl}
          onCopy={() => copyIndividual(credentials.databaseUrl)}
          mask={!showPassword}
          onToggleMask={() => setShowPassword(!showPassword)}
          full
        />
      </div>

      <div className="instructions">
        <h4>Next Steps:</h4>
        <ol>
          <li>Copy the credentials above</li>
          <li>Add them to your project's <code>.env</code> file</li>
          <li>Install <code>@supabase/supabase-js</code> in your project</li>
          <li>Initialize Supabase client with the credentials</li>
        </ol>
      </div>

      <div className="code-example">
        <h4>Quick Start Example:</h4>
        <pre>
          <code>{`import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

// Ready to use!
const { data } = await supabase
  .from('your_table')
  .select('*')`}</code>
        </pre>
      </div>
    </div>
  );
}

interface CredentialItemProps {
  label: string;
  value: string;
  onCopy: () => void;
  mask?: boolean;
  onToggleMask?: () => void;
  full?: boolean;
}

function CredentialItem({ label, value, onCopy, mask, onToggleMask, full }: CredentialItemProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const displayValue = mask ? value.slice(0, 8) + '...' + value.slice(-4) : value;

  return (
    <div className={`credential-item ${full ? 'full-width' : ''}`}>
      <label>{label}</label>
      <div className="value-row">
        <code className={mask ? 'masked' : ''}>{displayValue}</code>
        <div className="actions">
          {onToggleMask && (
            <button
              className="icon-button"
              onClick={onToggleMask}
              title={mask ? 'Show' : 'Hide'}
            >
              {mask ? '👁️' : '🙈'}
            </button>
          )}
          <button
            className="icon-button"
            onClick={handleCopy}
            title="Copy"
          >
            {copied ? '✓' : '📋'}
          </button>
        </div>
      </div>
    </div>
  );
}
