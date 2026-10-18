import { describe, expect, it } from 'vitest';
import { looksLikePasswordShare } from '../../../src/services/server/passwordShare.js';

describe('looksLikePasswordShare', () => {
  it('catches a password handed over for a machine', () => {
    for (const text of [
      'connect to 203.0.113.7 as root, password: Hunter2',
      'ssh deploy@web.example.com password is S3cret!x',
      'the sudo password = letmein99',
      'server login ubuntu / pass Tr0ub4dor&3',
      'Here is the VPS: host web.example.com user root passwd: correcthorse',
      'my server password is MyCat2024',
    ]) expect(looksLikePasswordShare(text), text).toBe(true);
  });

  it('lets ordinary talk about passwords and code through', () => {
    for (const text of [
      'the password field on the login page is broken on the server',
      'reset password emails are not sent from the server',
      'add a password policy to the ssh config',
      'const password = form.get("password") on the server route',
      'the password is wrong when I log in to the server',
      'make the password required on the signup form',
      'password: hunter2', // no machine mentioned: not this rule's business
      'deploy the site to the server with my ssh key',
    ]) expect(looksLikePasswordShare(text), text).toBe(false);
  });
});
