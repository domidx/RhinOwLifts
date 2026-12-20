import { describe, expect, it } from 'vitest';
import { repoUrl } from '../../src/config/links';

describe('repoUrl', () => {
  it('maps a GitHub Pages address to the repository', () => {
    expect(repoUrl({ hostname: 'domidx.github.io', pathname: '/RhinOwLifts/' })).toBe('https://github.com/domidx/RhinOwLifts');
    expect(repoUrl({ hostname: 'domidx.github.io', pathname: '/RhinOwLifts/index.html' })).toBe('https://github.com/domidx/RhinOwLifts');
  });
  it('uses the user site repository at the root', () => {
    expect(repoUrl({ hostname: 'someone.github.io', pathname: '/' })).toBe('https://github.com/someone/someone.github.io');
  });
  it('falls back for other addresses', () => {
    expect(repoUrl({ hostname: 'localhost', pathname: '/' })).toBe('https://github.com/domidx/RhinOwLifts');
    expect(repoUrl({ hostname: 'example.com', pathname: '/x/' })).toBe('https://github.com/domidx/RhinOwLifts');
  });
});
