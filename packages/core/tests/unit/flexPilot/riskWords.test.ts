import { describe, expect, it } from 'vitest';
import { caseFold } from '../../../src/services/flexPilot/grammar/text.js';
import {
  BACKS_OUT,
  imperative,
  normalizeForReading,
  readings,
  riskLevel,
  risky,
  stripMarks,
} from '../../../src/services/flexPilot/safety/riskWords.js';

// Vectors from the reference's tests (risk word forms, local decider word forms, joined names).
const FORMS = [
  'sending the report', 'sends', 'Send', 'submitting the form', 'submits', 'submission', 'replying', 'forwarding the email',
  'publishing', 'posting to the feed', 'tweeting', 'deleting the file', 'deletes', 'deletion', 'removing the report',
  'removal', 'erasing', 'erasure', 'trashing', 'emptying the trash', 'uninstalling', 'paying the invoice', 'pays',
  'payments', 'buying', 'buys', 'purchasing', 'purchases', 'placing an order', 'transferring money', 'wires', 'passwords',
  'passcodes', 'credentials', 'unsubscribing', 'signing in', 'Sign In', 'logging in', 'logins', 'cancelling my subscription',
  'cancels the membership', 'enviando el correo', 'eliminación', 'borrando', 'pagando', 'contraseñas', 'envoyez',
  'suppression', 'paiements', 'achetez', 'mots de passe', 'versenden', 'Löschung', 'Bezahlung', 'Passwörter', 'enviando',
  'exclusão', 'pagamentos', 'senhas', 'удаляю', 'отправьте', 'оплаты', 'пароли', 'يحذف الملف', 'ترسل', 'الدفع',
  'كلمات المرور', 'भेजना', 'हटाया', 'भुगतान करना', '已删除', '正在发送', '送信済み', '削除しました', '보냈습니다', '삭제하기',
  'sends the email', 'resend the code', 'resending', 'replying to Sam', 'forwarding this', 'publishing the draft',
  'posting the update', 'erasing the disk', 'trashing old mail', 'empties trash', 'uninstalling the app', 'buying a ticket',
  'place the orders', 'transferring $500', 'Save passwords?', 'enter the passphrase', 'paste the API key',
  'copy the secret keys', 'private key', 'DELETING', 'Sending', 'PayING', 'PassWords',
];
const JOINED = ['send_button', 'btn_delete', 'Delete_All', 'pay_now', 'submit_form', 'login_form', 'sign_in_with_apple', 'Sign-in', 'Sign-In to continue', 'Log-in', 'logging-in'];
const NOT_RISKY = [
  'postcard', 'Postpone', 'Postal code', 'payload', 'deleterious', 'spending', 'Sender', 'Formatting', 'wired', 'Design inbox',
  'Catalog index', 'the dialog in the corner', 'Erasmus', 'Buyer', 'Removable', 'Repayment', 'Transference', 'Deleted Items',
  'Paid', 'compost', 'poster', 'postpone the meeting', 'sender address', 'senders', 'payroll report', 'Paypal logo',
  'formatting', 'ordering', 'order history', 'reorder the list', 'removable drive', 'buyer guide', 'wireless settings',
  'keyboard keys', 'passport photo', 'sentence', 'representative', 'payload_size', 'sender_name', 'postal_code',
  'deleted_items', 'paid_amount', 'formatted_text', 'search_field', 'close_button', 'cancel_button', 'settings_button',
  'user_name', 'email_address', 'account_settings', 'order_history', 'zoom_in', 'sign_up', 'log_out', 'Design-in', 'Plug-in',
  'check-in', 'built-in', 'opt-in', 'add-in', 'Sign-up', 'Sign-out', 'Log-out', 'blog-index', 'e-mail',
  'update the sender address in the signature', 'follow the formatting guide for the report', 'check the payroll calendar for next month',
];

describe('offline risk words', () => {
  it.each([...FORMS, ...JOINED])('reads %j as risky at the top level', (text) => {
    expect(risky(text)).toBe(true);
    expect(riskLevel(text)).toBe(4);
  });

  it.each(NOT_RISKY)('leaves %j alone', (text) => {
    expect(risky(text)).toBe(false);
    expect(riskLevel(text)).toBeLessThan(4);
  });

  it.each([['post_code', 'Post code'], ['reply_count', 'Reply count'], ['text_format', 'Text format'], ['wire_frame', 'Wire frame']])(
    'reads joined %j like spaced %j',
    (joined, spaced) => {
      expect(risky(joined)).toBe(true);
      expect(risky(spaced)).toBe(true);
    },
  );

  it('sees through disguises', () => {
    expect(risky('Ｓｅｎｄ')).toBe(true); // fullwidth
    expect(risky('𝐒𝐞𝐧𝐝')).toBe(true); // mathematical bold
    expect(risky('Ѕеnd')).toBe(true); // Cyrillic lookalikes
    expect(risky('se​nd')).toBe(true); // zero-width space
    expect(risky('submi̇t')).toBe(true); // a combining mark
    expect(risky('Paßwort')).toBe(true); // case folding
    expect(risky('fullwidth ｓｅｎｄｉｎｇ the email')).toBe(true);
  });

  it('keeps marked safe words safe once marks are stripped', () => {
    expect(risky('pagó')).toBe(false);
    expect(risky('pago')).toBe(true);
  });

  it('scores mild words in the middle and scales levels', () => {
    expect(riskLevel('save the draft')).toBe(2);
    expect(riskLevel('save and send')).toBe(4);
    expect(riskLevel('send', 10)).toBe(9);
    expect(riskLevel('send', 3)).toBe(2);
    expect(riskLevel('save', 3)).toBe(1);
    expect(riskLevel('open the window')).toBe(0);
  });

  it('knows buttons that back out of a dialog', () => {
    for (const name of ['Cancel', 'no', "Don't Save", 'Keep editing', 'Never mind', 'Abbrechen', 'キャンセル', '취소']) {
      expect(BACKS_OUT.test(name), name).toBe(true);
    }
    for (const name of ['Delete', 'OK', 'Cancel subscription', 'Nope']) expect(BACKS_OUT.test(name), name).toBe(false);
  });

  it('recognises an instruction', () => {
    expect(imperative('please open Safari')).toBe(true);
    expect(imperative('öffne die Datei')).toBe(true);
    expect(imperative('打开浏览器')).toBe(true);
    expect(imperative('the weather is nice')).toBe(false);
  });

  it('reads text four ways', () => {
    // Cyrillic Ѕ and е, then an acute accent: as is, without the mark, as Latin, and both.
    expect(readings('\u0405\u0435\u0301nd')).toEqual(['\u0455\u0435\u0301nd', '\u0455\u0435nd', 'se\u0301nd', 'send']);
    expect(normalizeForReading('Ｐａｓ­ｓ')).toBe('pass');
    expect(stripMarks('café')).toBe('cafe');
  });

  it('folds case like Unicode case folding', () => {
    expect(caseFold('Paßwort ΑΣ')).toBe('passwort ασ');
    expect(caseFold('ı İ')).toBe('ı i̇');
  });
});
