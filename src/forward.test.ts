import { describe, expect, it } from 'vitest';
import { forwardRedirects } from './forward';

describe('forwardRedirects', () => {
  it('writes nothing when the setting is off', () => {
    expect(forwardRedirects(undefined)).toBeNull();
    expect(forwardRedirects('  ')).toBeNull();
  });
  it('sends every page to the same page under the bar on the shared site', () => {
    expect(forwardRedirects('https://racsy.netlify.app/velvetbanjo')).toContain(
      '/*  https://racsy.netlify.app/velvetbanjo/:splat?moved=1  302!',
    );
    expect(forwardRedirects('https://racsy.netlify.app/charlies/')).toContain('https://racsy.netlify.app/charlies/:splat?moved=1');
  });
  it('refuses anything but a plain https address', () => {
    expect(() => forwardRedirects('racsy.netlify.app/buddies')).toThrow();
    expect(() => forwardRedirects('http://racsy.netlify.app/buddies')).toThrow();
    expect(() => forwardRedirects('https://racsy.netlify.app/buddies?x=1')).toThrow();
  });
});
