import { tastes, familiarShare, type TasteLevel } from './picks';
import type { Personal } from './usePersonal';

export function TasteControl({ personal }: { personal: Personal }) {
  const known = Math.round(familiarShare[personal.taste] * 100);
  return (
    <div className="taste-control">
      <strong>Familiar or new?</strong>
      <div role="group" aria-label="Recommendation balance" className="taste-steps">
        {(Object.keys(tastes) as TasteLevel[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={personal.taste === key}
            onClick={() => personal.setTaste(key)}
          >
            {tastes[key]}
          </button>
        ))}
      </div>
      <div className="taste-meter" aria-hidden="true">
        <i style={{ width: known + '%' }} />
      </div>
      <div className="taste-legend" aria-live="polite">
        <span>{known}% familiar</span>
        <span>{100 - known}% new</span>
      </div>
      <p className="hint">
        A target for Daylist, Daily mix, mood mixes, radio, autoplay and Smart Shuffle. Your library and listening
        history supply familiar tracks. The balance depends on available music.
      </p>
    </div>
  );
}
