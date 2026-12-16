import { useEffect, useRef } from 'react';
import { Modal } from '../../components/ui';
import { backend, type TvRemoteLink } from '../../data';
import type { TvCommand } from '../../shared/tvZoom';
import { sitePath } from '../../brand';

/**
 * Zoom the TV's bracket from the host's phone or iPad. Works when the TV opens
 * /tv itself (smart TV browser or a laptop). The side panel on the TV never moves.
 */
export function TvRemoteModal({ open, onClose, tournamentId }: { open: boolean; onClose: () => void; tournamentId: string }) {
  const link = useRef<TvRemoteLink | null>(null);

  useEffect(() => {
    if (!open) return;
    const l = backend.tvRemote(tournamentId);
    link.current = l;
    return () => {
      l.close();
      link.current = null;
    };
  }, [open, tournamentId]);

  const send = (cmd: TvCommand) => link.current?.send(cmd);
  const pad = 'btn-secondary btn-lg text-3xl h-20 w-20 p-0';

  return (
    <Modal open={open} onClose={onClose} title="🔍 Zoom the TV bracket">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <button className="btn-primary btn-lg text-2xl" onClick={() => send({ kind: 'zoom', step: 1 })}>
            ＋ Zoom in
          </button>
          <button className="btn-secondary btn-lg text-2xl" onClick={() => send({ kind: 'zoom', step: -1 })}>
            − Zoom out
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3 w-fit mx-auto" aria-label="Move the view">
          <span />
          <button className={pad} aria-label="Show more above" onClick={() => send({ kind: 'pan', dx: 0, dy: -1 })}>↑</button>
          <span />
          <button className={pad} aria-label="Show more on the left" onClick={() => send({ kind: 'pan', dx: -1, dy: 0 })}>←</button>
          <button className="btn-gold btn-lg h-20 w-20 p-0 text-base font-black" onClick={() => send({ kind: 'fit' })}>
            Fit all
          </button>
          <button className={pad} aria-label="Show more on the right" onClick={() => send({ kind: 'pan', dx: 1, dy: 0 })}>→</button>
          <span />
          <button className={pad} aria-label="Show more below" onClick={() => send({ kind: 'pan', dx: 0, dy: 1 })}>↓</button>
          <span />
        </div>
        <p className="text-sm text-muted">
          For a TV showing the <b className="text-ink">{sitePath('/tv')}</b> link (smart TV browser or a laptop). Mirroring this iPad instead? Pinch and drag the bracket on the iPad
          screen; double-tap to fit it again. A keyboard or TV remote works too: + and − zoom, arrows move, 0 fits.
        </p>
      </div>
    </Modal>
  );
}
