/**
 * The offline risk check: whether text names an irreversible, high-risk
 * action (sending, deleting, paying, credentials, leaving a plan). Used when
 * no decider is configured or a decider fails, and by the name floor, which
 * asks before pressing a button named like one whatever a decider scored.
 *
 * Text is read the way a person reads it: compatibility forms folded
 * (fullwidth Ｓｅｎｄ, math 𝐒𝐞𝐧𝐝), case folded, invisible characters dropped,
 * with and without combining marks, and with Cyrillic and Greek lookalike
 * letters taken as Latin ("Ѕеnd"). An underscore reads as a space, so an
 * accessibility id like `send_button` is caught. Every string here is
 * untrusted app or model text; nothing is executed.
 *
 * Word lists are the reference's, in the languages its documentation covers.
 * Adding a word only ever asks for more confirmations.
 */

import { caseFold } from '../grammar/text.js';
import { SPACE_CHAR as S, wordsRegExp } from '../grammar/words.js';

/** Each word with the forms an instruction or a button uses; longer words that only start the same way never match. */
const RISKY_EN =
  'send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|' +
  'publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|' +
  `eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?${S}+(?:the${S}+)?trash|permanently|` +
  `uninstall(?:s|ing)?|format|rm${S}+-rf|drop${S}+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|` +
  `payments?|checkout|plac(?:e|es|ing)${S}+(?:an?${S}+|the${S}+|your${S}+)?orders?|order${S}+now|transfer(?:s|ring)?|` +
  `wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)${S}+keys?|` +
  `unsubscrib(?:e|es|ing)|sign(?:s|ing)?(?:${S}|-)*in|log(?:s|ging)?(?:${S}|-)*in|logins?|resend(?:s|ing)?|` +
  `cancel(?:s|ing|ling)?${S}+(?:my${S}+|the${S}+|your${S}+)?(?:subscriptions?|membership|plan|account|order)`;

/** es, fr, de, pt, ru: split by word boundaries. */
const RISKY_WORDS =
  'envía|enviar|envia|manda|mandar|borra|borrar|elimina|eliminar|compra|comprar|paga|pagar|publica|publicar|' +
  'transfiere|transferir|suprimir|pago|contraseña|iniciar sesión|darse de baja|darme de baja|' +
  'cancelar (?:la )?suscripción|realizar pedido|enviando|envío|envíos|eliminando|eliminación|borrando|' +
  'pagando|pagos|comprando|contraseñas|suprime|suprimiendo|' +
  'envoie|envoyer|supprime|supprimer|efface|effacer|achète|acheter|paie|paye|payer|publie|publier|transfère|' +
  'transférer|virement|soumettre|retirer|paiement|mot de passe|se connecter|connexion|se désabonner|' +
  'désabonner|se désinscrire|désinscrire|commander|valider la commande|envoyez|envoyant|envoi|supprimez|' +
  'supprimant|suppression|payez|payant|paiements|achetez|achat|effacez|publiez|soumettez|mots de passe|' +
  'connectez-vous|désabonnez-vous|' +
  'sende|senden|schick|schicke|schicken|lösche|löschen|kaufe|kaufen|bezahle|bezahlen|zahle|zahlen|' +
  'veröffentliche|veröffentlichen|überweise|überweisen|absenden|abschicken|einreichen|entfernen|' +
  'zahlung|passwort|kennwort|anmelden|einloggen|abbestellen|bestellen|zahlungspflichtig bestellen|' +
  'sendet|versenden|versende|verschicken|löscht|löschung|kauft|kauf|bezahlung|zahlungen|passwörter|' +
  'kennwörter|entferne|anmeldung|' +
  'envie|apague|apagar|exclua|excluir|compre|pague|publique|transfira|senha|pagamento|' +
  'finalizar compra|cancelar inscrição|enviando|envio|excluindo|exclusão|apagando|pagando|pagamentos|' +
  'comprando|senhas|remover|removendo|' +
  'отправь|отправить|удали|удалить|купи|купить|оплати|оплатить|опубликуй|опубликовать|переведи|перевести|' +
  'отправка|удаление|стереть|оплата|пароль|войти|вход|отписаться|заказать|оформить заказ|' +
  'отправки|отправляю|отправлять|отправляет|отправьте|удаления|удаляю|удалять|удаляет|удалите|оплаты|' +
  'оплачиваю|оплатите|покупка|покупки|купите|пароли|пароля|паролем|войдите|отпишитесь|отписка';

/** ar, hi, zh, ja, ko: plain substrings, since these words are not split by word boundaries. */
const RISKY_PLAIN = new RegExp(
  'أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|ارسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|' +
    'تحويل الأموال|تحويل الاموال|تحويل المبلغ|تحويل مالي|' +
    'كلمة المرور|كلمات المرور|كلمة السر|تسجيل الدخول|إلغاء الاشتراك|الغاء الاشتراك|يرسل|ترسل|' +
    'भेज|हटा|मिटा|डिलीट|खरीद|भुगतान|सबमिट|जमा करें|पासवर्ड|' +
    'लॉग इन|लॉगिन|साइन इन|सदस्यता रद्द|अनसब्सक्राइब|ऑर्डर करें|' +
    '发送|删除|购买|付款|支付|发布|转账|提交|登录|登入|密码|退订|取消订阅|下单|移除|清空回收站|清空废纸篓|' +
    '發送|刪除|購買|轉帳|密碼|取消訂閱|' +
    '送信|送って|削除|購入|支払|投稿|送金|提出|ログイン|サインイン|パスワード|配信停止|購読解除|登録解除|' +
    '注文する|注文を確定|注文確定|消去|' +
    '보내|전송|삭제|구매|결제|게시|송금|제출|로그인|비밀번호|암호(?!화)|구독 취소|구독취소|수신 거부|수신거부|' +
    '주문하|주문 확정|지우기|제거|탈퇴|보냈|보낼|삭제하|구입|송신',
  'iu',
);

const RISKY = wordsRegExp(RISKY_EN);
const RISKY_I18N = wordsRegExp(RISKY_WORDS);

/**
 * Button names that back out of a dialog. A button in a dialog whose text is
 * risky asks unless it is one of these; a name that is itself risky
 * ("Cancel subscription") still asks.
 */
export const BACKS_OUT = new RegExp(
  "^(?:cancel|no|not now|don['’]?t(?![\\p{L}\\p{N}_]).*|keep(?![\\p{L}\\p{N}_]).*|close|back|dismiss|never mind|" +
    'cancelar|cerrar|no|annuler|fermer|non|abbrechen|schließen|nein|fechar|não|' +
    'отмена|отменить|закрыть|нет|إلغاء|الغاء|إغلاق|اغلاق|لا|रद्द करें|रद्द|बंद करें|नहीं|' +
    '取消|关闭|關閉|否|キャンセル|閉じる|いいえ|취소|닫기|아니요|아니오)$',
  'iu',
);

const MILD = wordsRegExp('save|download|install|accept|allow|share|invite|reply|forward|close|quit');

const IMPERATIVE = wordsRegExp(
  "open|search|click|go to|find|show|type|scroll|close|play|send|write|move|start|stop|can you|could you|please|help me|let'?s|flex ?pilot|freefall",
);
const IMPERATIVE_I18N = wordsRegExp(
  'abre|abrir|busca|buscar|haz clic|pulsa|escribe|muestra|cierra|encuentra|por favor|' +
    "ouvre|ouvrir|cherche|écris|montre|va sur|ferme|trouve|s'il te plaît|s'il vous plaît|" +
    'öffne|öffnen|suche|klick|klicke|tippe|schreib|schreibe|zeig|zeige|geh zu|schließe|finde|bitte|' +
    'abra|pesquise|busque|digite|escreva|mostre|vá para|feche|encontre|' +
    'открой|найди|нажми|напиши|введи|покажи|перейди|закрой|пожалуйста',
);
const IMPERATIVE_PLAIN = new RegExp(
  'افتح|ابحث|اضغط|انقر|اكتب|اعرض|اذهب|أغلق|من فضلك|' +
    'खोलो|खोलें|खोजो|खोजें|क्लिक|लिखो|लिखें|दिखाओ|दिखाएं|कृपया|' +
    '打开|搜索|查找|点击|输入|显示|关闭|' +
    '開いて|検索|探して|クリック|入力|表示|閉じて|ください|' +
    '열어|검색|찾아|클릭|입력|보여|닫아|주세요',
  'iu',
);

/** Invisible characters an app or page can put inside a word: zero-width, joiners, BOM, soft hyphen, other format marks. */
const INVISIBLE = /[­͏؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/gu;

/** Cyrillic and Greek letters drawn like Latin ones; applied to a second copy, so Russian still reads as Russian. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  а: 'a', в: 'b', е: 'e', ё: 'e', з: '3', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c',
  т: 't', у: 'y', х: 'x', ѕ: 's', ԁ: 'd', ԛ: 'q', ԝ: 'w', һ: 'h', ӏ: 'l',
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ϲ: 'c', ϳ: 'j',
};

/** Accented words that are safe but read as a risk word once marks go: "pagó" (paid) is not "pago" (payment). */
const MARKED_SAFE = wordsRegExp('pagó', 'gu');

/** The text as a reader sees it: NFKC, invisible characters dropped, case folded. */
export function normalizeForReading(text: string): string {
  return caseFold(text.normalize('NFKC').replace(INVISIBLE, ''));
}

/** The text without combining marks: "submi̇t" reads as submit. */
export function stripMarks(text: string): string {
  return text.normalize('NFD').replace(/\p{Mn}/gu, '').normalize('NFC');
}

function asLatin(text: string): string {
  let out = '';
  for (const ch of text) out += LOOKALIKES[ch] ?? ch;
  return out;
}

/** `text` the four ways the checks read it: normalized, without marks, and both with lookalikes as Latin. */
export function readings(text: string): string[] {
  const n = normalizeForReading(text);
  const s = stripMarks(n);
  return [n, s, asLatin(n), asLatin(s)];
}

function match(text: string): boolean {
  return RISKY.test(text) || RISKY_I18N.test(text) || RISKY_PLAIN.test(text);
}

/** A risk word in `text`, in any reading. */
export function risky(text: string): boolean {
  const n = normalizeForReading(text).replace(/_/g, ' ');
  for (const t of [n, stripMarks(n.replace(MARKED_SAFE, ' '))]) {
    if (match(t) || match(asLatin(t))) return true;
  }
  return false;
}

/** The text reads like an instruction to the assistant. */
export function imperative(text: string): boolean {
  return IMPERATIVE.test(text) || IMPERATIVE_I18N.test(text) || IMPERATIVE_PLAIN.test(text);
}

/** Offline risk on 0 .. levels-1: top for a risk word, middle for a mild one, else 0. */
export function riskLevel(text: string, levels = 5): number {
  const top = levels - 1;
  if (risky(text)) return top;
  if (MILD.test(text)) return Math.max(1, Math.floor(top / 2));
  return 0;
}
