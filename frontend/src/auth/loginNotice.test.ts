import { describe, expect, it } from 'vitest';
import { clearLoginNotice, markLoginNotice, peekLoginNotice } from './loginNotice';

describe('loginNotice', () => {
  it('keeps a self-revoke notice until the login page reads it', () => {
    clearLoginNotice();
    expect(peekLoginNotice()).toBeNull();
    markLoginNotice('ended');
    expect(peekLoginNotice()).toBe('ended');
    clearLoginNotice();
    expect(peekLoginNotice()).toBeNull();
  });
});
