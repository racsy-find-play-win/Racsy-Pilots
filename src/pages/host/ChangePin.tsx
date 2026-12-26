import { useContext, useState } from 'react';
import { Modal, useToast } from '../../components/ui';
import { backend, type ApiError } from '../../data';
import { HostCtx } from '../../hooks/host';
import { PIN_MAX, pinProblem } from '../../shared/hostPin';

const EMPTY = { current: '', next: '', again: '' };

/** The host changes this bar's PIN. This device stays signed in; every other one needs the new PIN. */
export function ChangePinModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { expire } = useContext(HostCtx);
  const [pins, setPins] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setPins(EMPTY);
    setError(null);
    onClose();
  };
  const save = async () => {
    if (busy) return;
    const problem = pinProblem(pins.current, pins.next, pins.again);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await backend.changePin(pins.current, pins.next);
      close();
      toast({ tone: 'ok', text: 'PIN changed. Other devices need the new one.' });
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 401) expire();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="field h-14 text-2xl font-black tracking-[0.3em]"
        value={pins[key]}
        onChange={(e) => {
          setError(null);
          setPins({ ...pins, [key]: e.target.value.replace(/\D/g, '').slice(0, PIN_MAX) });
        }}
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
      />
    </label>
  );

  return (
    <Modal open={open} onClose={close} title="Change host PIN">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {field('current', 'Current PIN', 'current-password')}
        {field('next', 'New PIN, 4 to 12 digits', 'new-password')}
        {field('again', 'New PIN again', 'new-password')}
        {error && (
          <p className="text-danger font-semibold" role="alert">
            {error}
          </p>
        )}
        <p className="text-muted">This device stays signed in. Every other device signed in as host needs the new PIN.</p>
        <button type="submit" className="btn-primary btn-lg w-full" disabled={busy}>
          {busy ? 'Saving…' : 'Save new PIN'}
        </button>
      </form>
    </Modal>
  );
}
