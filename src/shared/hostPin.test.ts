import { describe, expect, it } from 'vitest';
import { pinProblem } from './hostPin';

describe('changing the host PIN', () => {
  it('accepts 4 to 12 digits typed the same way twice', () => {
    expect(pinProblem('987654', '987654')).toBeNull();
    expect(pinProblem('0000', '0000')).toBeNull();
    expect(pinProblem('123456789012')).toBeNull();
  });
  it('says what is wrong', () => {
    for (const bad of ['', '987', '1234567890123', '98a6']) expect(pinProblem(bad, bad)).toMatch(/4 to 12 digits/);
    expect(pinProblem('9876', '9875')).toMatch(/don’t match/);
    expect(pinProblem('9876', '')).toMatch(/don’t match/);
  });
});
