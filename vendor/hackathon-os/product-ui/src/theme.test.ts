import { describe, expect, it } from 'vitest';
import { themes } from './theme.js';

describe('theme registry', () => {
  it('keeps all themes semantic and complete', () => {
    expect(Object.keys(themes)).toHaveLength(4);
    for (const theme of Object.values(themes)) {
      expect(theme.tokens['--canvas']).toBeDefined();
      expect(theme.tokens['--surface']).toBeDefined();
      expect(theme.tokens['--focus']).toBeDefined();
      expect(theme.tokens['--font-body']).toBeDefined();
    }
  });
});
