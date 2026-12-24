import { useEffect, useState } from 'react';

/** Follows the system until pressed. Not remembered, because this app stores nothing. */
export function ThemePicker() {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => void (document.documentElement.dataset.theme = dark ? 'dark' : 'light'), [dark]);
  return <button type="button" className="plain" onClick={() => setDark(!dark)}>{dark ? 'Light' : 'Dark'} mode</button>;
}
