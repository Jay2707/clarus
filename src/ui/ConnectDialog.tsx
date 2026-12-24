import { useEffect, useRef, useState } from 'react';

interface Props {
  connected: boolean;
  onSave: (key: string) => void;
  onClose: () => void;
}

export function ConnectDialog({ connected, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState('');
  useEffect(() => ref.current?.showModal(), []);

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="connect-title">
      <form method="dialog" onSubmit={() => key.trim() && onSave(key.trim())}>
        <h2 id="connect-title">Connect Claude</h2>
        <p>Clarix finds the clauses without any AI service. Claude adds a plain-language answer and, for a rejection, a draft reply.</p>
        <p>When you ask, your question and the eight clauses found are sent to Anthropic. The rest of your policy is not. Emails, phone numbers and ID numbers are masked first, but names are not. Your API account pays for each answer.</p>
        <label htmlFor="api-key" className="field">Anthropic API key</label>
        <input id="api-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={connected ? 'Connected. Paste a new key to replace it.' : 'sk-ant-…'} />
        <p className="quiet">Held in memory only. Reload the page and it is gone.</p>
        <div className="ask-row">
          <button className="primary" disabled={!key.trim()}>Connect</button>
          {connected && <button type="button" onClick={() => { onSave(''); ref.current?.close(); }}>Disconnect</button>}
          <button type="button" className="plain" onClick={() => ref.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
