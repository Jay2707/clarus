import { useEffect, useState } from 'react';

/** The copies of a multi-part form, plus the carbon sheet between them and the film they end up on. */
const THEMES = [
  ['white', 'White copy'],
  ['canary', 'Canary copy'],
  ['pink', 'Pink copy'],
  ['green', 'Green copy'],
  ['carbon', 'Carbon sheet'],
  ['film', 'Microfiche'],
] as const;

const KEY = 'proviso-theme';

function initial(): string {
  try {
    const stored = localStorage.getItem(KEY);
    if (THEMES.some(([id]) => id === stored)) return stored!;
  } catch {
    // Storage is blocked. Fall through to the system setting.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'carbon' : 'white';
}

export function ThemePicker() {
  const [theme, setTheme] = useState(initial);
  useEffect(() => void (document.documentElement.dataset.copy = theme), [theme]);

  return (
    <fieldset className="themes">
      <legend>Theme</legend>
      {THEMES.map(([id, label]) => (
        <label key={id} className={id} title={label}>
          <input
            type="radio"
            name="theme"
            checked={theme === id}
            onChange={() => {
              setTheme(id);
              try {
                localStorage.setItem(KEY, id);
              } catch {
                // Storage is blocked. The theme lasts until the page reloads.
              }
            }}
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
