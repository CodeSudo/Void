import { EQ_BANDS, EQ_PRESETS } from './audioFx';

const hz = (f: number) => (f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`);
const db = (v: number) => `${v > 0 ? '+' : ''}${v} dB`;
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

// Settings section for crossfade and the equalizer.
export default function Sound({
  gapless,
  onGapless,
  crossfade,
  onCrossfade,
  eq,
  eqSupported,
  onEqToggle,
  onEqGain,
  onEqPreset,
}: {
  gapless: boolean;
  onGapless(value: boolean): void;
  crossfade: number;
  onCrossfade(s: number): void;
  eq: { on: boolean; gains: number[] };
  eqSupported?: boolean;
  onEqToggle(on: boolean): void;
  onEqGain(index: number, gain: number): void;
  onEqPreset(gains: number[]): void;
}) {
  return (
    <>
      <section>
        <h2>Track transitions</h2>
        <div className="set-row">
          <span>Gapless playback</span>
          <button
            className={'switch' + (gapless ? ' on' : '')}
            role="switch"
            aria-label="Gapless playback"
            aria-checked={gapless}
            onClick={() => onGapless(!gapless)}
          >
            <i />
          </button>
        </div>
        <p className="hint">Prepare the next track to minimize gaps when crossfade is off.</p>
        <div className="set-row">
          <label htmlFor="fade-seconds">Crossfade</label>
          <div className="fade-setting">
            <input
              id="fade-seconds"
              type="range"
              min={0}
              max={12}
              step={1}
              value={crossfade}
              aria-valuetext={crossfade ? crossfade + ' seconds' : 'Off'}
              onChange={(e) => onCrossfade(Number(e.target.value))}
            />
            <output htmlFor="fade-seconds">{crossfade ? crossfade + ' s' : 'Off'}</output>
          </div>
        </div>
        <p className="hint">
          Crossfade blends the end of a song into the next and shortens for brief tracks. Both settings work with
          compatible JioSaavn tracks. YouTube, device files and room guests use normal transitions.
        </p>
      </section>

      <section>
        <h2>Equalizer</h2>
        <div className="set-row">
          <span id="eq-label">Shape the sound</span>
          <button
            role="switch"
            aria-checked={eq.on}
            aria-labelledby="eq-label"
            className={`switch${eq.on ? ' on' : ''}`}
            onClick={() => onEqToggle(!eq.on)}
          >
            <i />
          </button>
        </div>
        {eqSupported === false && (
          <p className="hint warn">Your browser or the audio source blocks the equalizer, so it’s switched off.</p>
        )}
        <div className={`eqbox${eq.on ? '' : ' off'}`}>
          <div className="chips" role="group" aria-label="Equalizer presets">
            {Object.entries(EQ_PRESETS).map(([name, g]) => (
              <button
                key={name}
                disabled={!eq.on}
                aria-pressed={same(eq.gains, g)}
                className={`chip${same(eq.gains, g) ? ' on' : ''}`}
                onClick={() => onEqPreset(g)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="bands">
            {EQ_BANDS.map((f, i) => (
              <div className="band" key={f}>
                <label htmlFor={`eq-${i}`}>{hz(f)}</label>
                <input
                  id={`eq-${i}`}
                  className="scrub"
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={eq.gains[i]}
                  disabled={!eq.on}
                  style={{
                    '--p': `${((eq.gains[i] + 12) / 24) * 100}%`,
                    '--b': `${((eq.gains[i] + 12) / 24) * 100}%`,
                  }}
                  onChange={(e) => onEqGain(i, +e.target.value)}
                />
                <output htmlFor={`eq-${i}`}>{db(eq.gains[i])}</output>
              </div>
            ))}
          </div>
        </div>
        <p className="hint">Works with JioSaavn tracks. Other sources play without it.</p>
      </section>
    </>
  );
}
