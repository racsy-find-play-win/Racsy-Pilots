import { useSearchParams } from 'react-router-dom';
import { BRAND } from '../brand';

/**
 * /join: where the code on the bar's TV leads. The web sign-up replaces this page with a redirect
 * (Racsy app's own web version, same ?code=), so this only stands in until that address is known.
 */
export function Join() {
  const [params] = useSearchParams();
  const code = (params.get('code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return (
    <div className="mx-auto max-w-md text-center space-y-5 py-8">
      <h1 className="text-3xl font-black">Play at {BRAND.bar}</h1>
      <p className="text-lg text-muted">Racsy! sign-up opens here soon. Until then, tell the host your name and they'll add you.</p>
      {code && (
        <div className="card p-5 space-y-3">
          <div className="text-muted font-semibold">Check-in code</div>
          <div className="text-4xl font-black tracking-wider">{code}</div>
          <a className="btn-primary w-full" href={`racsy://join?code=${code}`}>
            Open the Racsy! app
          </a>
        </div>
      )}
    </div>
  );
}
