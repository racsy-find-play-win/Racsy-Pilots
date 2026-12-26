import { describe, expect, it } from 'vitest';
import { pinProblem } from './hostPin';

describe('changing the host PIN', () => {
  it('accepts 4 to 12 digits typed the same way twice', () => {
    expect(pinProblem('1234', '987654', '987654')).toBeNull();
    expect(pinProblem('1234', '0000', '0000')).toBeNull();
    expect(pinProblem('1234', '123456789012')).toBeNull();
  });
  it('says what is wrong, first problem first', () => {
    expect(pinProblem('', '9876', '9876')).toMatch(/current PIN/);
    expect(pinProblem('1234', '987', '987')).toMatch(/4 to 12 digits/);
    expect(pinProblem('1234', '1234567890123')).toMatch(/4 to 12 digits/);
    expect(pinProblem('1234', '98a6', '98a6')).toMatch(/4 to 12 digits/);
    expect(pinProblem('1234', '1234', '1234')).toMatch(/same as the current/);
    expect(pinProblem('1234', '9876', '9875')).toMatch(/don’t match/);
  });
});
