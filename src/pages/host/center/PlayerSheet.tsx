import { useState } from 'react';
import { Avatar } from '../../../components/Avatar';
import { Modal, useConfirm } from '../../../components/ui';
import { useHostAction } from '../../../hooks/host';
import type { Player } from '../../../shared/model';

/** Everything the host can do to one player: fix the name, reset the picture, take them off tonight's list. */
export function PlayerSheet({ player, onClose, onSaved, onRemove }: { player: Player | null; onClose: () => void; onSaved: () => void; onRemove?: (id: string) => void }) {
  return (
    <Modal open={!!player} onClose={onClose} title={player?.display_name ?? ''}>
      {player && <PlayerForm key={player.id} player={player} onSaved={onSaved} onRemove={onRemove} />}
    </Modal>
  );
}

function PlayerForm({ player, onSaved, onRemove }: { player: Player; onSaved: () => void; onRemove?: (id: string) => void }) {
  const [name, setName] = useState(player.display_name);
  const { run, busy } = useHostAction();
  const confirm = useConfirm();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run('updatePlayer', { id: player.id, name })) !== undefined) onSaved();
      }}
    >
      <label className="block">
        <span className="label">Name on the bracket and TV</span>
        <input className="field text-lg" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoCapitalize="words" />
      </label>
      <button className="btn-primary btn-lg w-full" disabled={busy || !name.trim() || name.trim() === player.display_name}>
        Save name
      </button>
      {player.avatar && (
        <div className="flex items-center gap-4 border-t border-line pt-3">
          <Avatar player={player} className="h-12 w-12" />
          <button
            type="button"
            className="txt-danger"
            disabled={busy}
            onClick={async () => {
              if (!(await confirm({ title: `Reset ${player.display_name}’s picture?`, body: 'They go back to their default character and can pick again.', confirm: 'Reset picture', dismiss: 'Keep it', tone: 'danger' }))) return;
              if ((await run('resetAvatar', { playerId: player.id })) !== undefined) onSaved();
            }}
          >
            Reset picture
          </button>
        </div>
      )}
      {onRemove && (
        <div className="border-t border-line pt-2">
          <button type="button" className="txt-danger" disabled={busy} onClick={() => onRemove(player.id)}>
            Remove from tonight
          </button>
        </div>
      )}
    </form>
  );
}
