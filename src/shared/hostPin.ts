/** Host PIN rules, shared by the form, the server and demo mode. The database checks them again. */
export const PIN_MIN = 4;
export const PIN_MAX = 12;

/** What's wrong with a PIN change before anything is sent, or null when it's ready to save. */
export function pinProblem(current: string, next: string, again?: string): string | null {
  if (!current) return 'Enter the current PIN';
  if (!/^\d+$/.test(next) || next.length < PIN_MIN || next.length > PIN_MAX) return `Use ${PIN_MIN} to ${PIN_MAX} digits for the new PIN`;
  if (next === current) return 'The new PIN is the same as the current one';
  if (again !== undefined && again !== next) return 'The two new PINs don’t match';
  return null;
}
