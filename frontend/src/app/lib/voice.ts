/**
 * Voice entry: the browser's own speech recognition turns speech into text, and parseSpoken()
 * turns that text into an entry: "chai 20 cash" → ₹20, "Chai", Cash Wallet.
 * Works with English, Hindi and Gujarati, in Latin or native script, and with mixed speech
 * ("petrol 500 UPI Lite thi", "salary 52000 aavya", "दूध पचास रुपये").
 * Nothing is saved automatically: the result only fills the quick-add form.
 */

export type VoiceLang = 'en-IN' | 'hi-IN' | 'gu-IN';
export const VOICE_LANGS: { code: VoiceLang; label: string }[] = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'हिंदी' },
  { code: 'gu-IN', label: 'ગુજરાતી' },
];
const LANG_KEY = 'em_voice_lang';
export const savedVoiceLang = (): VoiceLang => {
  const v = localStorage.getItem(LANG_KEY) as VoiceLang | null;
  if (v && VOICE_LANGS.some((l) => l.code === v)) return v;
  const nav = navigator.language.toLowerCase();
  return nav.startsWith('gu') ? 'gu-IN' : nav.startsWith('hi') ? 'hi-IN' : 'en-IN';
};
export const saveVoiceLang = (l: VoiceLang) => localStorage.setItem(LANG_KEY, l);

// ---------------------------------------------------------------- numbers
const NATIVE_DIGITS: Record<string, string> = {};
'०१२३४५६७८९'.split('').forEach((d, i) => { NATIVE_DIGITS[d] = String(i); });
'૦૧૨૩૪૫૬૭૮૯'.split('').forEach((d, i) => { NATIVE_DIGITS[d] = String(i); });

/** Small numbers people say as words (English, Hindi, Gujarati; Latin and native script). */
const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, nav: 9, das: 10,
  be: 2, tran: 3, bees: 20, bis: 20, vees: 20, vis: 20, tees: 30, tis: 30, trees: 30, chalis: 40, chaalis: 40, pachas: 50, pachaas: 50, pachchis: 25, pachees: 25,
  saath: 60, sattar: 70, assi: 80, ensi: 80, nabbe: 90, nevu: 90, dedh: 1.5, dhai: 2.5, adhi: 2.5,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30,
  'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90, 'डेढ़': 1.5, 'ढाई': 2.5,
  'એક': 1, 'બે': 2, 'ત્રણ': 3, 'ચાર': 4, 'પાંચ': 5, 'છ': 6, 'સાત': 7, 'આઠ': 8, 'નવ': 9, 'દસ': 10, 'વીસ': 20, 'પચ્ચીસ': 25, 'ત્રીસ': 30,
  'ચાલીસ': 40, 'પચાસ': 50, 'સાઠ': 60, 'સિત્તેર': 70, 'એંસી': 80, 'નેવું': 90, 'દોઢ': 1.5, 'અઢી': 2.5,
};
const MULTIPLIERS: Record<string, number> = {
  hundred: 100, sau: 100, so: 100, 'सौ': 100, 'સો': 100,
  thousand: 1000, hazar: 1000, hazaar: 1000, hajar: 1000, hajaar: 1000, k: 1000, 'हज़ार': 1000, 'हजार': 1000, 'હજાર': 1000,
  lakh: 100000, lac: 100000, lakhs: 100000, 'लाख': 100000, 'લાખ': 100000,
};

// ---------------------------------------------------------------- meaning words
const INCOME_WORDS = ['received', 'receive', 'got', 'credited', 'income', 'mila', 'mile', 'mili', 'aaya', 'aaye', 'aayi', 'aavya', 'aavyo', 'aavi', 'malya', 'maliya', 'malyo', 'jama',
  'मिला', 'मिले', 'मिली', 'आया', 'आए', 'आयी', 'जमा', 'આવ્યા', 'આવ્યો', 'મળ્યા', 'મળ્યો', 'જમા'];
/** Descriptions that are almost always money coming in. */
const INCOME_DESC = /^(salary|pagar|cashback|refund|interest|bonus|dividend|तनख्वाह|वेतन|पगार|પગાર)$/i;
const YESTERDAY_WORDS = ['yesterday', 'kal', 'gaikal', 'gai kal', 'कल', 'ગઈકાલે', 'ગઈ કાલે', 'કાલે'];
/** Words that carry no meaning for the description. */
const FILLER = new Set(['rs', 'rupees', 'rupee', 'rupaye', 'rupaiye', 'rupiya', 'rupiye', 'rupia', 'inr', 'from', 'by', 'via', 'using', 'with', 'for', 'on', 'of', 'the', 'a', 'an', 'to', 'in', 'paid', 'pay', 'spent', 'spend', 'expense',
  'se', 'thi', 'ma', 'mein', 'me', 'ka', 'ki', 'ke', 'nu', 'no', 'ni', 'na', 'kharch', 'kharcha', 'kharchya', 'diye', 'diya', 'aapya', 'apya', 'chukavya', 'bhara', 'bharya', 'liye', 'lidha', 'today', 'aaj', 'aje',
  'रुपये', 'रुपए', 'रुपया', 'रु', 'से', 'में', 'का', 'की', 'के', 'खर्च', 'दिए', 'दिया', 'आज', 'रूपिया',
  'રૂપિયા', 'રૂ', 'થી', 'માં', 'નું', 'ના', 'ની', 'નો', 'ખર્ચ', 'આપ્યા', 'ચૂકવ્યા', 'આજે', 'and', 'aur', 'ane', 'और', 'અને']);

/** Extra names people use for common account kinds. */
const ACCOUNT_ALIASES: { test: RegExp; match: (name: string, type: string) => boolean }[] = [
  { test: /\b(upi ?lite|lite)\b|लाइट|લાઇટ/i, match: (n) => /lite/i.test(n) },
  { test: /\b(cash|nakad|nakadi|rokda|rokad|rokadi)\b|कैश|नकद|રોકડ|કેશ/i, match: (n, t) => t === 'cash' || /cash/i.test(n) },
  { test: /\b(credit ?card|card)\b|कार्ड|કાર્ડ/i, match: (_n, t) => t === 'credit_card' },
  { test: /\b(gpay|google ?pay|phonepe|phone ?pe|paytm|upi)\b|यूपीआई|યુપીઆઈ/i, match: (n, t) => t === 'upi' || t === 'wallet' || /upi|gpay|paytm|phonepe/i.test(n) },
];

export interface SpokenEntry {
  amount?: number;
  kind?: 'expense' | 'income';
  description?: string;
  accountId?: number;
  yesterday?: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/[₹,]/g, ' ').replace(/[।.?!]/g, ' ').replace(/\s+/g, ' ').trim();
const nativeToLatinDigits = (s: string) => s.replace(/[०-९૦-૯]/g, (d) => NATIVE_DIGITS[d] ?? d);

/** Pulls the amount out of a list of words; returns it and the indexes it used. */
function findAmount(words: string[]): { amount?: number; used: Set<number> } {
  const used = new Set<number>();
  // 1) Plain digits: "1250", "1.5k", "2 hazar" (digit followed by a multiplier).
  for (let i = 0; i < words.length; i++) {
    const m = words[i].match(/^(\d+(?:\.\d+)?)(k)?$/);
    if (!m) continue;
    let n = parseFloat(m[1]) * (m[2] ? 1000 : 1);
    used.add(i);
    const mult = MULTIPLIERS[words[i + 1]];
    if (mult && !m[2]) { n *= mult; used.add(i + 1); }
    // "2 hazar 500" → 2500
    const tail = words[i + 2] && /^\d+$/.test(words[i + 2]) && mult ? parseFloat(words[i + 2]) : 0;
    if (tail && tail < (mult ?? 0)) { n += tail; used.add(i + 2); }
    return { amount: n, used };
  }
  // 2) Number words: "paanch sau", "do hazar paanch sau", "fifty", "पचास".
  let total = 0, chunk = 0, any = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in UNITS) { chunk += UNITS[w]; any = true; used.add(i); continue; }
    if (w in MULTIPLIERS && (any || chunk)) {
      const mult = MULTIPLIERS[w];
      if (mult >= 1000) { total += (chunk || 1) * mult; chunk = 0; } else { chunk = (chunk || 1) * mult; }
      used.add(i); continue;
    }
    if (any) break; // the number has ended
  }
  const amount = total + chunk;
  return amount > 0 ? { amount, used } : { amount: undefined, used: new Set() };
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, c: string) => sp + c.toUpperCase());

/** Turns recognised speech into the parts of an entry. Unknown parts are left out. */
export function parseSpoken(text: string, accounts: { id: number; name: string; type: string }[], knownWhat: string[] = []): SpokenEntry {
  const out: SpokenEntry = {};
  let s = norm(nativeToLatinDigits(text));
  if (!s) return out;

  if (YESTERDAY_WORDS.some((w) => new RegExp(`(^|\\s)${w}(\\s|$)`, 'i').test(s))) out.yesterday = true;
  // Account: a spoken account name wins, then the aliases (cash, card, UPI Lite…).
  const byLength = [...accounts].sort((a, b) => b.name.length - a.name.length);
  const spokenName = byLength.find((a) => a.name.trim().length > 1 && s.includes(a.name.toLowerCase()));
  const spokenAccountText = spokenName?.name;
  if (spokenName) { out.accountId = spokenName.id; s = s.replace(spokenName.name.toLowerCase(), ' '); }
  else {
    for (const alias of ACCOUNT_ALIASES) {
      const m = s.match(alias.test);
      if (!m) continue;
      const acc = accounts.find((a) => alias.match(a.name, a.type));
      if (acc) { out.accountId = acc.id; s = s.replace(m[0], ' '); break; }
    }
  }

  // After the account is taken out, so "credit card" doesn't read as "credited".
  if (INCOME_WORDS.some((w) => new RegExp(`(^|\\s)${w}(\\s|$)`, 'i').test(s))) out.kind = 'income';

  const words = s.split(' ').filter(Boolean);
  const { amount, used } = findAmount(words);
  if (amount) out.amount = Math.round(amount * 100) / 100;

  const rest = words.filter((w, i) => !used.has(i) && !FILLER.has(w)
    && !INCOME_WORDS.includes(w) && !YESTERDAY_WORDS.includes(w) && !(w in MULTIPLIERS));
  let desc = rest.join(' ').trim();
  if (desc) {
    // Prefer the spelling you already use ("chai" → "Chai / Nasta" if that's your chip).
    const hit = knownWhat.find((k) => k.toLowerCase() === desc.toLowerCase())
      ?? knownWhat.find((k) => k.toLowerCase().startsWith(desc.toLowerCase()) || desc.toLowerCase().startsWith(k.toLowerCase().split(/[\s/]/)[0]));
    desc = hit ?? titleCase(desc);
    out.description = desc.slice(0, 60);
  } else if (spokenAccountText) {
    // "salary 52000 aavya": the only word left was the account's name, so it was the description.
    out.description = spokenAccountText; out.accountId = undefined;
  }
  if (!out.kind && out.description && INCOME_DESC.test(out.description.trim())) out.kind = 'income';
  return out;
}

// ---------------------------------------------------------------- speech recognition
interface RecognitionLike {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
const Recognition = (): (new () => RecognitionLike) | undefined =>
  (window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => RecognitionLike }).webkitSpeechRecognition;

export const voiceSupported = () => !!Recognition();

/** Plain-language reason for a recognition error. */
export function voiceErrorText(code: string): string {
  switch (code) {
    case 'not-allowed': case 'service-not-allowed':
      return 'Microphone is blocked. Allow it for this site in your browser settings, or use the mic key on your keyboard.';
    case 'no-speech': return "Didn't hear anything. Tap the mic and speak a little louder.";
    case 'network': return 'Voice needs internet. Check your connection, or type it.';
    case 'audio-capture': return 'No microphone found.';
    default: return 'Voice entry stopped. Try again, or type it.';
  }
}

/**
 * Listens once. Calls onText with the words heard so far (live) and onDone with the final text.
 * Returns stop(): stop listening and use what was heard; stop(true) cancels without any callback.
 */
export function listen(lang: VoiceLang, h: { onText: (t: string) => void; onDone: (t: string) => void; onError: (code: string) => void }): (cancel?: boolean) => void {
  const R = Recognition();
  if (!R) { h.onError('unsupported'); return () => {}; }
  const rec = new R();
  rec.lang = lang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  let finalText = ''; let live = ''; let cancelled = false;
  rec.onresult = (e) => {
    if (cancelled) return;
    live = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript + ' '; else live += r[0].transcript;
    }
    h.onText((finalText + live).trim());
  };
  let failed = false;
  rec.onerror = (e) => { if (!cancelled && e.error !== 'aborted') { failed = true; h.onError(e.error); } };
  rec.onend = () => { if (!failed && !cancelled) h.onDone((finalText || live).trim()); };
  try { rec.start(); } catch { h.onError('start'); }
  return (cancel = false) => {
    cancelled = cancel;
    try { if (cancel) rec.abort(); else rec.stop(); } catch { /* already stopped */ }
  };
}
