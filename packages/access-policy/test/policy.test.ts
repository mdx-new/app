import { describe, expect, it } from 'vitest';
import {
  accessLabel,
  canAssignRole,
  canRead,
  narrowAudience,
  PUBLIC_READER,
  roleAtLeast,
} from '../src/index.ts';

describe('roles', () => {
  it('are cumulative', () => {
    expect(roleAtLeast('owner', 'viewer')).toBe(true);
    expect(roleAtLeast('editor', 'reviewer')).toBe(false);
    expect(roleAtLeast(null, 'viewer')).toBe(false);
  });

  it('cannot be used to climb above your own', () => {
    expect(canAssignRole('admin', null, 'admin')).toBe(true);
    expect(canAssignRole('admin', null, 'owner')).toBe(false);
    expect(canAssignRole('admin', 'owner', 'viewer')).toBe(false);
    expect(canAssignRole('reviewer', null, 'viewer')).toBe(false);
  });
});

describe('reading', () => {
  it('lets anyone read public content', () => {
    expect(canRead([], PUBLIC_READER)).toBe(true);
  });

  it('needs one matching audience for restricted content', () => {
    expect(canRead(['customer', 'partner'], PUBLIC_READER)).toBe(false);
    expect(canRead(['customer', 'partner'], { all: false, audiences: ['partner'] })).toBe(true);
    expect(canRead(['staff'], { all: false, audiences: ['partner'] })).toBe(false);
    expect(canRead(['staff'], { all: true, audiences: [] })).toBe(true);
  });
});

describe('inheritance', () => {
  it('only ever narrows', () => {
    expect(narrowAudience([], undefined)).toEqual({ ok: true, value: [] });
    expect(narrowAudience(['staff', 'partner'], undefined)).toEqual({
      ok: true,
      value: ['staff', 'partner'],
    });
    expect(narrowAudience(['staff', 'partner'], ['staff'])).toEqual({ ok: true, value: ['staff'] });
    expect(narrowAudience([], ['customer'])).toEqual({ ok: true, value: ['customer'] });
    expect(narrowAudience(['staff'], ['customer'])).toEqual({ ok: false, extra: ['customer'] });
  });

  it('names a set of audiences the same way regardless of order', () => {
    expect(accessLabel(['b', 'a', 'a'])).toBe('a+b');
    expect(accessLabel([])).toBe('public');
  });
});
