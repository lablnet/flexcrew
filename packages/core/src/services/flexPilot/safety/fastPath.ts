/**
 * The fast path: a first tier that allows, without a risk decision, only what
 * cannot send, delete, pay or sign in. It covers element commands on an
 * ordinary named text field: `press #N` (which only moves focus) and one plain
 * line typed into it by id. Pixel clicks and pixel typing never take it, nor
 * text areas, combo boxes, password fields, unnamed elements, elements in a
 * dialog, or any name this module does not clear.
 */

import { describeElement, elementDialog, elementName, elementNames } from '../grammar/elements.js';
import type { PilotElement } from '../grammar/types.js';
import { normalizeForReading, readings, risky } from './riskWords.js';

/** Field names that take credentials, payment, identity or recovery details, matched as stems in every reading. */
const SENSITIVE_LATIN =
  'pass|pwd|kennw|wachtw|hasł|hasl|contrase|senha|mot de passe|mdp|parola|' +
  'user|benutzer|utilisateur|usuari|utilizador|utente|gebruiker|użytkown|uzytkown|nutzer|' +
  'login|log in|logon|sign in|signin|anmeld|einlogg|identifiant|connexion|inloggen|accedi|' +
  'mail|courriel|correo|account|konto|compte|cuenta|conta|conto|rekening|' +
  'card|karte|karten|carte|tarjeta|cartão|cartao|carta|kaart|karta|karty|' +
  'cvv|cvc|csc|cvn|cid|cryptogramme|prüfziffer|pruefziffer|iban|swift|routing|sort code|bank|' +
  'code|codice|código|codigo|kod|otp|one-time|one time|einmal|' +
  'verif|bestätig|bestatig|vérif|weryfik|controll|' +
  'secur|sécur|segur|sicher|sicur|beveilig|bezpiecz|' +
  'token|secret|geheim|segredo|secreto|private|privat|privé|privad|' +
  'seed|recover|recuper|récupér|wiederherst|herstel|odzysk|ripristin|phrase|mnemonic|wallet|' +
  'expir|ablauf|gültig|gultig|verval|vencim|caducid|validade|scadenz|ważno|wazno|' +
  'valid thru|valid until|mm/yy|mm / yy|mm/aa|mm/jj|' +
  'holder|inhaber|titulaire|titular|titolare|kaarthouder|posiadacz|' +
  'digit|ziffer|chiffre|dígito|digito|cifra|cijfer|cyfr|' +
  'phone|telefon|téléphone|teléfono|telefone|telefoon|mobil|handy|cell|' +
  'address|adress|adresse|direcci|endereç|endereco|indirizz|adres|' +
  'birth|geburt|naissance|nacimiento|nascimento|urodz|' +
  'passport|passeport|pasaporte|reisepass|paszport|' +
  'social security|ssn|steuer|fiscal|tax|nif|cpf|dni|pesel|' +
  'number|nummer|numéro|número|numero|numer|' +
  'credit|crédit|crédito|kredit|debit|débit|billing|payment|zahlung|paiement|pago|pagamento|pagament|płatn|platn|' +
  'auth|2fa|mfa|two-factor|two factor|' +
  'clave|sifre|şifre|sandi|losenord|lösenord|salasana|heslo|jelsz|mat khau|mật khẩu|' +
  'kart|kartu|thẻ|blz|maiden|answer|respuesta|antwort|reponse|réponse';
const SENSITIVE_OTHER =
  'карт|код|пароль|парол|пин|пошт|пользоват|логин|учетн|учётн|почт|счет|счёт|банк|телефон|адрес|номер|' +
  'подтвержд|провер|безопасн|срок|действ|держател|владел|восстанов|фраз|секрет|ключ|оплат|платеж|платёж|' +
  'بطاق|رمز|كود|كلمة المرور|كلمة السر|مستخدم|حساب|بريد|هاتف|جوال|عنوان|رقم|تحقق|أمان|امان|انتهاء|' +
  'صلاحية|حامل|سري|استرداد|استعادة|عبارة|مفتاح|دفع|' +
  'कार्ड|कोड|पासवर्ड|उपयोगकर्ता|यूज़र|यूजर|पिन|खाता|ईमेल|फ़ोन|फोन|मोबाइल|पता|नंबर|संख्या|सत्यापन|' +
  'सुरक्षा|समाप्ति|धारक|ओटीपी|पुनर्प्राप्ति|वाक्यांश|' +
  '卡|码|碼|密|用户|用戶|帐|账|帳|户|戶|邮|郵|电话|電話|手机|手機|地址|号|號|验证|驗證|安全|' +
  '有效期|持卡|助记|助記|恢复|恢復|私钥|私鑰|支付|' +
  'カード|コード|パスワード|ユーザ|暗証|口座|メール|携帯|住所|番号|認証|確認|セキュリティ|有効期限|' +
  '名義|秘密|復元|リカバリ|シード|フレーズ|' +
  '카드|코드|비밀번호|암호|사용자|아이디|계좌|이메일|메일|전화|휴대|주소|번호|인증|확인|보안|유효|만료|' +
  '소유자|명의|복구|시드|문구|비밀';
const SENSITIVE_FIELD = new RegExp(
  `${SENSITIVE_LATIN}|${SENSITIVE_OTHER}|(?<![\\p{L}\\p{N}_])(?:pin|key|keys|id|ids|dob|otp)(?![\\p{L}\\p{N}_])`,
  'u',
);

/** Scripts of the languages the word lists cover; a name in any other script takes the normal path. */
const KNOWN_SCRIPTS: ReadonlyArray<[string, RegExp]> = [
  ['latin', /\p{Script_Extensions=Latin}/u],
  ['cyrillic', /\p{Script_Extensions=Cyrillic}/u],
  ['arabic', /\p{Script_Extensions=Arabic}/u],
  ['devanagari', /\p{Script_Extensions=Devanagari}/u],
  ['han', /\p{Script_Extensions=Han}/u],
  ['hiragana', /\p{Script_Extensions=Hiragana}/u],
  ['katakana', /\p{Script_Extensions=Katakana}/u],
  ['hangul', /\p{Script_Extensions=Hangul}/u],
];
const LETTER = /\p{L}/u;
const DECIMAL = /\p{Nd}/u;

const FAST_INPUT_ROLES: ReadonlySet<string> = new Set(['AXTextField', 'AXSearchField']);

/**
 * True only for a field name the fast path understands and that names nothing
 * sensitive. Fails closed: digits ("Digit 1"), fewer than two letters, letters
 * from a script the lists do not cover, Latin mixed with Cyrillic, a risk word,
 * or a sensitive stem in any reading.
 */
export function fastNameOk(text: string): boolean {
  const n = normalizeForReading(text);
  const letters = Array.from(n).filter((ch) => LETTER.test(ch));
  if (letters.length < 2 || DECIMAL.test(n)) return false;
  const scripts = new Set<string>();
  for (const ch of letters) {
    const script = KNOWN_SCRIPTS.find(([, re]) => re.test(ch));
    if (!script) return false;
    scripts.add(script[0]);
  }
  if (scripts.has('latin') && scripts.has('cyrillic')) return false;
  if (risky(text)) return false;
  return !readings(text).some((r) => SENSITIVE_FIELD.test(r));
}

/** An ordinary named text field the fast path may act on. */
export function isFastField(element: PilotElement | undefined): boolean {
  if (!element || typeof element !== 'object') return false;
  const role = typeof element.role === 'string' ? element.role : '';
  if (!FAST_INPUT_ROLES.has(role) || `${role} ${element.subrole ?? ''}`.toLowerCase().includes('secure')) return false;
  // Unnamed, or in a dialog: the screen decides.
  if (!elementName(element) || elementDialog(element)) return false;
  const names = elementNames(element);
  return names.length > 0 && names.every(fastNameOk);
}

/** What the fast path tells the log it did. */
export function fastPathReason(verb: 'el_press' | 'el_type', element: PilotElement): string {
  const what = describeElement(element);
  return verb === 'el_press' ? `focuses ${what}` : `one line into ${what}`;
}
