import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { drawCard, palettes, statsCard, type CardContent } from './cardArt';
import type { Stats } from '../domain/userdata';
import Modal from '../ui/Modal';
import { Ic } from '../ui/icons';

export function MusicCard({ content }: { content: CardContent }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [theme, select] = useState<keyof typeof palettes>('Tide');
  const [file, setFile] = useState<File>();
  const [failed, error] = useState(false);
  const model = JSON.stringify(content);
  useEffect(() => {
    let active = true;
    error(false);
    setFile(undefined);
    try {
      const el = canvas.current!;
      drawCard(el, JSON.parse(model), theme);
      el.toBlob((blob) => {
        if (!active) return;
        if (!blob) return error(true);
        setFile(
          new File([blob], 'void-' + (content.ranking ? 'listening' : 'song') + '.png', { type: 'image/png' }),
        );
      }, 'image/png');
    } catch {
      error(true);
    }
    return () => {
      active = false;
    };
  }, [model, theme]);
  const save = () => {
    if (!file) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(file);
    link.download = file.name;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  return (
    <div className="music-print">
      <canvas
        role="img"
        aria-label={content.title + ' · ' + content.subtitle + ' · ' + content.detail}
        ref={canvas}
      />
      <div className="ink-options" role="group" aria-label="Card colors">
        {(Object.keys(palettes) as (keyof typeof palettes)[]).map((key) => (
          <button key={key} aria-pressed={key === theme} onClick={() => select(key)}>
            <i style={{ backgroundColor: palettes[key][0] }} />
            {key}
          </button>
        ))}
      </div>
      {failed && <p role="alert">Couldn’t create this card on this device.</p>}
      <div className="acts">
        <button className="btn pri" onClick={save} disabled={!file}>
          <Ic.download s={16} />
          Save PNG
        </button>
        {file && navigator.canShare?.({ files: [file] }) && (
          <button
            className="btn"
            onClick={() =>
              navigator.share({ files: [file] }).catch((e) => {
                if (e.name !== 'AbortError') toast.error('Couldn’t share. Save the card instead.');
              })
            }
          >
            <Ic.share s={16} />
            Share card
          </button>
        )}
      </div>
    </div>
  );
}
export function StatsCard({ stats, label }: { stats: Stats; label: string }) {
  const [content, open] = useState<CardContent>();
  return (
    <>
      <button className="btn" onClick={() => open(statsCard(label, stats))}>
        <Ic.share s={16} />
        Share stats card
      </button>
      {content && (
        <Modal titleId="stats-print-title" onClose={() => open(undefined)}>
          <div className="choice-heading">
            <h2 id="stats-print-title">Listening card</h2>
            <button aria-label="Close card" onClick={() => open(undefined)}>
              <Ic.x />
            </button>
          </div>
          <MusicCard content={content} />
        </Modal>
      )}
    </>
  );
}
