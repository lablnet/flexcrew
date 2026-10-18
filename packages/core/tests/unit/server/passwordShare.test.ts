import { describe, expect, it } from 'vitest';
import { looksLikePasswordShare, redactPasswordShare, removedSecretNoticeFor } from '../../../src/services/server/passwordShare.js';

describe('passwords and keys in a chat message', () => {
  it('takes a machine password out and keeps the rest of the message', () => {
    expect(redactPasswordShare('connect to 203.0.113.7 as root, password: Hunter2 and deploy the site')).toEqual({
      text: 'connect to 203.0.113.7 as root, password: ****** and deploy the site', passwords: ['Hunter2'], privateKeys: 0,
    });
    expect(redactPasswordShare('ssh deploy@web.example.com password is S3cret!x').text).toBe('ssh deploy@web.example.com password is ******');
    expect(redactPasswordShare('the sudo password = letmein99').passwords).toEqual(['letmein99']);
  });

  it('takes a pasted private key out', () => {
    const found = redactPasswordShare('use this key\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXk\n-----END OPENSSH PRIVATE KEY-----\nfor the server');
    expect(found.text).toBe('use this key\n******\nfor the server');
    expect(found.privateKeys).toBe(1);
  });

  it('finds them in the forms people write', () => {
    for (const text of [
      'connect to 203.0.113.7 as root, password: Hunter2',
      'server login ubuntu / pass Tr0ub4dor&3',
      'Here is the VPS: host web.example.com user root passwd: correcthorse',
      'my server password is MyCat2024',
    ]) expect(looksLikePasswordShare(text), text).toBe(true);
  });

  it('leaves ordinary talk about passwords and code alone', () => {
    for (const text of [
      'the password field on the login page is broken on the server',
      'reset password emails are not sent from the server',
      'add a password policy to the ssh config',
      'const password = form.get("password") on the server route',
      'the password is wrong when I log in to the server',
      'make the password required on the signup form',
      'password: hunter2',
      'deploy the site to the server with my ssh key',
      'the password is ****** on the server',
    ]) {
      expect(looksLikePasswordShare(text), text).toBe(false);
      expect(redactPasswordShare(text).text).toBe(text);
    }
  });

  it('notes under a message that a secret was taken out of it', () => {
    expect(removedSecretNoticeFor(redactPasswordShare('ssh root@203.0.113.7 password: Hunter2').text)).toMatch(/took a password or key out of this message/);
    expect(removedSecretNoticeFor('nothing secret on the server')).toBeNull();
  });
});
