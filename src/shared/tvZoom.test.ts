import { describe, expect, it } from 'vitest';
import { apply, clamp, FIT, followView, isCommand, MAX_ZOOM, MIN_READABLE, zoomAt, type Dims } from './tvZoom';

// A 1000x500 bracket fitted into a 1500x900 box: base 1.5, so 1500x750 at zoom 1.
const d: Dims = { W: 1500, H: 900, w: 1000, h: 500, base: 1.5 };

describe('TV bracket zoom', () => {
  it('fit shows the whole bracket, centered', () => {
    expect(apply({ z: 3, x: 200, y: -100 }, { kind: 'fit' }, d)).toEqual(FIT);
  });

  it('zooming in from the center keeps it centered, and zooming out stops at fit', () => {
    const v = apply(FIT, { kind: 'zoom', step: 1 }, d);
    expect(v.z).toBeCloseTo(1.4);
    expect(v.x).toBe(0);
    expect(apply(FIT, { kind: 'zoom', step: -1 }, d)).toEqual(FIT);
  });

  it('never zooms past the maximum', () => {
    let v = FIT;
    for (let i = 0; i < 20; i++) v = apply(v, { kind: 'zoom', step: 1 }, d);
    expect(v.z).toBe(MAX_ZOOM);
  });

  it('can not pan when the whole bracket already fits', () => {
    expect(apply(FIT, { kind: 'pan', dx: 1, dy: 1 }, d)).toEqual(FIT);
  });

  it('right arrow shows more of the right side, and panning stops at the edge', () => {
    const z2 = { z: 2, x: 0, y: 0 };
    const v = apply(z2, { kind: 'pan', dx: 1, dy: 0 }, d);
    expect(v.x).toBe(-375); // content moves left by a quarter of the screen
    let far = z2;
    for (let i = 0; i < 10; i++) far = apply(far, { kind: 'pan', dx: 1, dy: 0 }, d);
    // At zoom 2 the bracket is 3000 wide in a 1500 box: at most 750 either way.
    expect(far.x).toBe(-750);
  });

  it('pinch zoom keeps the point under the fingers still', () => {
    const v = zoomAt(FIT, 2, 300, 0, d);
    // A point 300px right of center stays at 300px: x' = 300 - (300 - 0) * 2.
    expect(v.x).toBe(-300);
    expect(clamp(v, d)).toEqual(v);
  });

  it('accepts only well-formed remote commands', () => {
    expect(isCommand({ kind: 'zoom', step: 1 })).toBe(true);
    expect(isCommand({ kind: 'pan', dx: 0, dy: -1 })).toBe(true);
    expect(isCommand({ kind: 'zoom', step: 50 })).toBe(false);
    expect(isCommand({ kind: 'pan', dx: 9, dy: 0 })).toBe(false);
    expect(isCommand('fit')).toBe(false);
  });
});

describe('TV follows the table on big fields', () => {
  it('leaves a bracket that reads well alone', () => {
    expect(followView(d, 100, 100)).toBeNull();
  });

  it('zooms a too-small bracket to a readable size, centered on the match', () => {
    // A 2000x1800 bracket in a 1500x900 box: base 0.5, names at half size.
    const big: Dims = { W: 1500, H: 900, w: 2000, h: 1800, base: 0.5 };
    const v = followView(big, 0, -300)!;
    expect(v.z * big.base).toBeCloseTo(MIN_READABLE);
    expect(v.x).toBe(0);
    expect(v.y).toBeCloseTo(300 * MIN_READABLE);
  });

  it('never pans past the bracket edge', () => {
    const big: Dims = { W: 1500, H: 900, w: 2000, h: 1800, base: 0.5 };
    const v = followView(big, 0, -900)!;
    expect(v).toEqual(clamp(v, big));
    expect(v.y).toBeCloseTo((1800 * MIN_READABLE - 900) / 2);
  });
});
