'use client';

import { useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';

const guides = {
  'MCP Inspector': [
    'Add a server and choose Streamable HTTP.',
    'Paste the server address. Leave the Authorization header empty.',
    'Connect, sign in to Nexus, choose permissions and approve.',
  ],
  'Other MCP apps': [
    'Find the option to add a remote MCP server.',
    'Paste the server address and choose OAuth if asked.',
    'Sign in to Nexus, choose permissions and approve.',
  ],
};
type Guide = keyof typeof guides;

export function SetupGuide({ endpoint }: { endpoint: string }) {
  const [app, setApp] = useState<Guide>('MCP Inspector');
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpoint);
      setCopy('done');
    } catch {
      setCopy('failed');
    }
    setTimeout(() => setCopy('idle'), 2000);
  }

  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[var(--shadow-sm)]">
      <div className="flex min-h-[76px] items-center gap-3 border-b border-[var(--border-subtle)] px-5 sm:px-6">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-border)] bg-[var(--tint-accent)]">
          <Link2 className="h-4 w-4 text-[var(--accent-text)]" />
        </div>
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">Connect an app</h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-faint)]">Let an AI tool work with Nexus as you</p>
        </div>
      </div>

      <div className="space-y-4 px-5 py-5 sm:px-6">
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-[12.5px] text-[var(--text-primary)]">
            {endpoint}
          </code>
          <button
            type="button"
            onClick={copyEndpoint}
            className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[var(--accent)] px-3 text-[12px] font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[var(--accent-hover)] active:scale-[0.98]"
          >
            {copy === 'done' ? <Check size={14} className="animate-scale-in" /> : <Copy size={14} />}
            <span aria-live="polite">{copy === 'done' ? 'Copied' : copy === 'failed' ? 'Copy failed' : 'Copy'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Choose your app">
          {(Object.keys(guides) as Guide[]).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={app === name}
              onClick={() => setApp(name)}
              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors duration-150 ${app === name
                ? 'bg-[var(--tint-accent)] text-[var(--accent-text)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--hover-default)]'}`}
            >
              {name}
            </button>
          ))}
        </div>

        <ol key={app} className="animate-in-fast space-y-2">
          {guides[app].map((step, index) => (
            <li key={step} className="flex gap-3 text-[13px] text-[var(--text-muted)]">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] text-[11px] text-[var(--text-primary)]">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
