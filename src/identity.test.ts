import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import {
  cleanName,
  parseCookies,
  safeRedirectPath,
  setViewer,
  viewerOf,
  withViewer,
} from './identity.js';

const fakeRequest = (cookie: string | undefined, originalUrl = '/'): Request => {
  return {
    headers: {
      cookie,
    },
    originalUrl,
  } as unknown as Request;
};

interface CookieCall {
  name: string;
  value: string;
  options: unknown;
}

// Calls setViewer with fake objects and returns the cookie it set.
const signIn = (name: string, cookieHeader?: string): CookieCall => {
  const calls: CookieCall[] = [];
  const res = {
    cookie: (cookieName: string, value: string, options: unknown) => {
      calls.push({
        name: cookieName,
        value,
        options,
      });
    },
  } as unknown as Response;
  setViewer(fakeRequest(cookieHeader), res, name);
  assert.equal(calls.length, 1);
  return calls[0];
};

describe('parseCookies', () => {
  it('returns nothing for a missing header', () => {
    assert.deepEqual(parseCookies(undefined), {});
    assert.deepEqual(parseCookies(''), {});
  });

  it('parses several cookies and trims whitespace', () => {
    assert.deepEqual(parseCookies('a=1;  b=2 ; c=3'), {
      a: '1',
      b: '2',
      c: '3',
    });
  });

  it('decodes percent-encoding', () => {
    assert.deepEqual(parseCookies('player=Ana%20Smith'), {
      player: 'Ana Smith',
    });
  });

  it('keeps equals signs inside the value', () => {
    assert.deepEqual(parseCookies('token=a=b=c'), {
      token: 'a=b=c',
    });
  });

  it('skips pairs without an equals sign', () => {
    assert.deepEqual(parseCookies('junk; a=1'), {
      a: '1',
    });
  });

  it('skips malformed percent-encoding but keeps the others', () => {
    assert.deepEqual(parseCookies('bad=%E0%A4%A; ok=yes'), {
      ok: 'yes',
    });
  });

  it('lets a later duplicate win', () => {
    assert.deepEqual(parseCookies('a=1; a=2'), {
      a: '2',
    });
  });
});

describe('cleanName', () => {
  it('rejects non-strings', () => {
    assert.equal(cleanName(undefined), null);
    assert.equal(cleanName(null), null);
    assert.equal(cleanName(42), null);
    assert.equal(cleanName(['Ana']), null);
  });

  it('rejects empty and whitespace-only names', () => {
    assert.equal(cleanName(''), null);
    assert.equal(cleanName('   \t '), null);
  });

  it('trims and collapses internal whitespace', () => {
    assert.equal(cleanName('  Ana   Maria\t Smith '), 'Ana Maria Smith');
  });

  it('accepts exactly 24 characters and rejects 25', () => {
    assert.equal(cleanName('a'.repeat(24)), 'a'.repeat(24));
    assert.equal(cleanName('a'.repeat(25)), null);
  });

  it('measures length after cleaning', () => {
    assert.equal(cleanName(`  ${'a'.repeat(24)}  `), 'a'.repeat(24));
  });

  it('rejects control characters', () => {
    assert.equal(cleanName('An\u0000a'), null);
    assert.equal(cleanName('An\u001ba'), null);
    assert.equal(cleanName('An\u007fa'), null);
  });

  it('turns newlines into single spaces', () => {
    assert.equal(cleanName('Ana\nBen'), 'Ana Ben');
  });

  it('allows unicode and markup characters (they are escaped on output)', () => {
    assert.equal(cleanName('Zoë 🚢'), 'Zoë 🚢');
    assert.equal(cleanName('<b>'), '<b>');
  });
});

describe('viewerOf', () => {
  it('finds the name for a session the server issued', () => {
    const { value } = signIn('Ana');
    assert.equal(viewerOf(fakeRequest(`session=${value}`))?.name, 'Ana');
  });

  it('is null without a cookie or for a session id the server never issued', () => {
    assert.equal(viewerOf(fakeRequest(undefined)), null);
    assert.equal(viewerOf(fakeRequest('other=1')), null);
    assert.equal(viewerOf(fakeRequest(`session=${randomUUID()}`)), null);
    assert.equal(viewerOf(fakeRequest('session=')), null);
  });

  it('ignores a forged name cookie in the old format', () => {
    signIn('Alice');
    assert.equal(viewerOf(fakeRequest('player=Alice')), null);
  });

  it('ignores other cookies around it', () => {
    const { value } = signIn('Ben');
    assert.equal(viewerOf(fakeRequest(`a=1; session=${value}; b=2`))?.name, 'Ben');
  });
});

describe('safeRedirectPath', () => {
  it('allows same-site paths, including query strings', () => {
    assert.equal(safeRedirectPath('/games/abc'), '/games/abc');
    assert.equal(safeRedirectPath('/lobby?x=1'), '/lobby?x=1');
    assert.equal(safeRedirectPath('/'), '/');
  });

  it('falls back to the lobby for anything else', () => {
    for (const bad of [
      undefined,
      null,
      42,
      '',
      'games',
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      'javascript:alert(1)',
      ['/lobby'],
    ]) {
      assert.equal(safeRedirectPath(bad), '/lobby', String(bad));
    }
  });
});

describe('setViewer', () => {
  it('sets an httpOnly, lax, site-wide session cookie holding a random id, not the name', () => {
    const cookie = signIn('Ana');
    assert.equal(cookie.name, 'session');
    assert.match(cookie.value, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.ok(!cookie.value.includes('Ana'));
    assert.deepEqual(cookie.options, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('gives each new visitor a different session id', () => {
    assert.notEqual(signIn('Ana').value, signIn('Ana').value);
  });

  it('keeps the same session id and player id when a visitor changes their name', () => {
    const first = signIn('Ana');
    const before = viewerOf(fakeRequest(`session=${first.value}`));
    const renamed = signIn('Sarah', `session=${first.value}`);
    assert.equal(renamed.value, first.value);
    const after = viewerOf(fakeRequest(`session=${first.value}`));
    assert.equal(after?.name, 'Sarah');
    assert.equal(after?.id, before?.id);
  });

  it('gives the player a random id that is not the session id', () => {
    const { value } = signIn('Ana');
    const found = viewerOf(fakeRequest(`session=${value}`));
    assert.match(found?.id ?? '', /^[0-9a-f-]{36}$/);
    assert.notEqual(found?.id, value);
  });

  it('issues a new id instead of adopting one the server never issued', () => {
    const made = randomUUID();
    const cookie = signIn('Ana', `session=${made}`);
    assert.notEqual(cookie.value, made);
    assert.equal(viewerOf(fakeRequest(`session=${made}`)), null);
  });
});

describe('withViewer', () => {
  it('calls the handler with the session name and the same next function', () => {
    const { value } = signIn('Ana Lee');
    const seen: string[] = [];
    const res = {
      redirect: () => {
        assert.fail('should not redirect');
      },
    } as unknown as Response;
    const next = (): void => {
      assert.fail('should not call next itself');
    };
    const guarded = withViewer((_req, _res, viewer, handlerNext) => {
      seen.push(viewer.name);
      assert.equal(handlerNext, next);
    });
    guarded(fakeRequest(`session=${value}`), res, next);
    assert.deepEqual(seen, ['Ana Lee']);
  });

  it('redirects to the name form without calling the handler, remembering where the visitor was going', () => {
    const redirects: string[] = [];
    const res = {
      redirect: (url: string) => {
        redirects.push(url);
      },
    } as unknown as Response;
    const guarded = withViewer(() => {
      assert.fail('should not call the handler');
    });
    guarded(fakeRequest(undefined, '/games/abc?x=1'), res, () => {
      assert.fail('should not continue');
    });
    assert.deepEqual(redirects, ['/?next=%2Fgames%2Fabc%3Fx%3D1']);
  });
});
