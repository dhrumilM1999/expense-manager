import DateInput from '@/components/ui/DateInput';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import clsx from 'clsx';
import { X, Check, Undo2, ChevronRight, Mic, Square } from 'lucide-react';
import { api, apiErrorMessage } from '@/lib/api';
import { useAppStore } from '@/store/appStore';
import { usePrefs } from '@/store/featureStore';
import { guessCategoryId } from '@/lib/categoryGuess';
import { formatMoney } from '@/lib/format';
import { Account, Transaction } from '@/types';
import { useKeyboardInset, useLockScroll } from '@/lib/viewport';
import { listen, parseSpoken, savedVoiceLang, saveVoiceLang, voiceErrorText, voiceSupported, VOICE_LANGS, VoiceLang } from '@/lib/voice';

/**
 * Quick add — for "I just paid at the shop, note it now":
 * amount (keyboard opens at once) → tap what it was → tap where it was paid from → Save.
 * Chips learn from your own entries (most used descriptions and accounts first), the last
 * account you used is picked for you, and a toast lets you undo for a few seconds.
 * Anything else (notes, tags, receipt) stays one tap away in the full form.
 */

type Kind = 'expense' | 'income';

/** Open the sheet from anywhere: useQuickAdd.getState().open('expense') */
export const useQuickAdd = create<{ kind: Kind | null; voice: boolean; open: (k?: Kind, voice?: boolean) => void; close: () => void }>((set) => ({
  kind: null,
  voice: false,
  open: (k = 'expense', voice = false) => set({ kind: k, voice }),
  close: () => set({ kind: null, voice: false }),
}));

/** Pages listen for this to refresh their lists after a quick add (or its undo). */
export const TXN_CHANGED = 'em:txn-changed';
const announce = () => window.dispatchEvent(new Event(TXN_CHANGED));

const DEFAULT_WHAT: Record<Kind, string[]> = {
  expense: ['Shopping', 'Grocery', 'Food', 'Chai / Nasta', 'Petrol', 'Medicine', 'Recharge', 'Travel', 'Milk', 'Vegetables'],
  income: ['Salary', 'Cashback', 'Refund', 'Interest', 'Gift', 'Freelance'],
};
const LAST_KEY = 'em_quick_last';
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const timeNow = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`; };
const lastUsed = (k: Kind): number | undefined => { try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}')[k]; } catch { return undefined; } };
const rememberLast = (k: Kind, id: number) => {
  let all: Record<string, number> = {};
  try { all = JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}'); } catch { /* start fresh */ }
  localStorage.setItem(LAST_KEY, JSON.stringify({ ...all, [k]: id }));
};

/** Your recent entries of one kind, fetched once and refreshed after each add. */
const recentCache: Partial<Record<Kind, Transaction[]>> = {};
async function loadRecent(k: Kind): Promise<Transaction[]> {
  if (recentCache[k]) return recentCache[k]!;
  try {
    const res = await api.get('/transactions.php', { params: { type: k, limit: 300 } });
    recentCache[k] = res.data.transactions ?? [];
  } catch { recentCache[k] = []; }
  return recentCache[k]!;
}

export default function QuickAdd() {
  const { kind: openKind, voice: startVoice, close } = useQuickAdd();
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  // Hide the toast after a few seconds.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(t);
  }, [toast]);

  const undo = async () => {
    if (!toast) return;
    const id = toast.id;
    setToast(null);
    try {
      await api.delete('/transactions.php', { params: { id } });
      recentCache.expense = undefined; recentCache.income = undefined;
      await useAppStore.getState().refreshAccounts();
      announce();
    } catch (err) { alert(apiErrorMessage(err, 'Could not undo.')); }
  };

  return (
    <>
      {openKind && (
        <Sheet
          initialKind={openKind}
          startVoice={startVoice}
          onClose={close}
          onSaved={(id, text) => { close(); setToast({ id, text }); }}
        />
      )}
      {toast && (
        <div className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 z-50" role="status">
          <div className="flex items-center gap-2 rounded-xl bg-ink text-paper shadow-lg px-3 py-2.5 text-sm">
            <Check size={16} className="text-income shrink-0" />
            <span className="flex-1 min-w-0 truncate">{toast.text}</span>
            <button onClick={undo} className="flex items-center gap-1 font-semibold px-2 py-1 rounded-lg hover:bg-paper/10" style={{ color: '#7FD8B4' }}>
              <Undo2 size={14} /> Undo
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Sheet({ initialKind, startVoice, onClose, onSaved }: { initialKind: Kind; startVoice?: boolean; onClose: () => void; onSaved: (id: number, text: string) => void }) {
  const navigate = useNavigate();
  const { accounts, categories, refreshAll, refreshAccounts } = useAppStore();
  const prefs = usePrefs();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [amount, setAmount] = useState('');
  const [what, setWhat] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [pickedByHand, setPickedByHand] = useState(false);
  const [date, setDate] = useState(ymd(new Date()));
  const [recent, setRecent] = useState<Transaction[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useLockScroll(true);
  const kb = useKeyboardInset(true);

  const active = useMemo(() => accounts.filter((a) => !a.is_archived), [accounts]);

  useEffect(() => { if (!accounts.length) refreshAll(); }, [accounts.length, refreshAll]);
  useEffect(() => { loadRecent(kind).then(setRecent); }, [kind]);
  // Close with Esc.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Most used descriptions first, then common ones to fill the row.
  const whatChips = useMemo(() => {
    const count = new Map<string, { label: string; n: number }>();
    recent.forEach((t) => {
      const label = (t.description ?? '').trim();
      if (!label || label.length > 24 || /^(wallet|atm)$/i.test(label)) return;
      const k = label.toLowerCase();
      count.set(k, { label, n: (count.get(k)?.n ?? 0) + 1 });
    });
    const mine = [...count.values()].sort((a, b) => b.n - a.n).slice(0, 8).map((x) => x.label);
    const extra = DEFAULT_WHAT[kind].filter((d) => !mine.some((m) => m.toLowerCase() === d.toLowerCase()));
    return [...mine, ...extra].slice(0, 12);
  }, [recent, kind]);

  // Accounts in the order you're likely to want them: last used, your default, most used, the rest.
  const orderedAccounts = useMemo(() => {
    const uses = new Map<number, number>();
    recent.forEach((t) => uses.set(Number(t.account_id), (uses.get(Number(t.account_id)) ?? 0) + 1));
    const last = lastUsed(kind);
    const pref = Number(prefs.defaultAccountId) || undefined;
    const score = (a: Account) => (a.id === last ? 1e6 : 0) + (a.id === pref ? 1e5 : 0) + (uses.get(a.id) ?? 0);
    return [...active].sort((a, b) => score(b) - score(a));
  }, [active, recent, kind, prefs.defaultAccountId]);

  // Keep suggesting the most likely account (it improves once your recent entries load)
  // until you tap one yourself.
  useEffect(() => {
    if (pickedByHand && active.some((a) => a.id === accountId)) return;
    if (orderedAccounts.length) setAccountId(orderedAccounts[0].id);
  }, [orderedAccounts, accountId, active, pickedByHand]);

  // ---- Voice entry: speak "chai 20 cash", the form fills in, you check it and Save. ----
  const canVoice = useMemo(() => voiceSupported(), []);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(savedVoiceLang);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const stopRef = useRef<((cancel?: boolean) => void) | null>(null);
  useEffect(() => () => stopRef.current?.(true), []);
  const applySpeech = (text: string) => {
    const r = parseSpoken(text, active, whatChips);
    if (r.kind) setKind(r.kind);
    if (r.amount) setAmount(String(r.amount));
    if (r.description) setWhat(r.description);
    if (r.accountId) { setAccountId(r.accountId); setPickedByHand(true); }
    if (r.yesterday) setDate(ymd(new Date(Date.now() - 864e5)));
    if (!r.amount) setError("Didn't catch the amount. Say it again, or type it.");
  };
  const startListening = (lang: VoiceLang) => {
    setError(null); setHeard(''); setListening(true);
    amountRef.current?.blur(); // keep the keyboard out of the way while speaking
    stopRef.current = listen(lang, {
      onText: setHeard,
      onDone: (t) => { setListening(false); setHeard(t); if (t) applySpeech(t); },
      onError: (code) => { setListening(false); setError(voiceErrorText(code)); },
    });
  };
  const toggleVoice = () => { if (listening) stopRef.current?.(); else startListening(voiceLang); };
  const pickLang = (l: VoiceLang) => {
    setVoiceLang(l); saveVoiceLang(l);
    if (listening) { stopRef.current?.(true); startListening(l); } // switch language mid-way: start again in the new one
  };
  // Opened from the "speak" shortcut: start listening straight away.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (startVoice && canVoice && !autoStarted.current && active.length) { autoStarted.current = true; toggleVoice(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startVoice, canVoice, active.length]);

  const amt = Math.abs(parseFloat(amount) || 0);
  const account = active.find((a) => a.id === accountId);
  const label = what.trim() || (kind === 'expense' ? 'Expense' : 'Income');

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!amt) { setError('Enter the amount.'); amountRef.current?.focus(); return; }
    if (!account) { setError(kind === 'expense' ? 'Pick where you paid from.' : 'Pick where the money came in.'); return; }
    setSaving(true); setError(null);
    try {
      const { data } = await api.post('/transactions.php', {
        type: kind, amount: amt, account_id: account.id,
        category_id: guessCategoryId(categories, label, kind),
        // Today's entries keep the real time, so they stay in the order you added them.
        txn_date: `${date} ${date === ymd(new Date()) ? timeNow() : '12:00:00'}`,
        description: label,
      });
      rememberLast(kind, account.id);
      recentCache[kind] = undefined;
      await refreshAccounts();
      announce();
      onSaved(Number(data.transaction_id ?? data.id), `${kind === 'expense' ? 'Spent' : 'Received'} ${formatMoney(amt)} · ${label} · ${account.name}`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save. Check your connection and try again.'));
    } finally { setSaving(false); }
  };

  const moreDetails = () => {
    onClose();
    navigate('/transactions', { state: { openAdd: kind, description: what.trim() || undefined } });
  };

  const today = ymd(new Date());
  const yesterday = ymd(new Date(Date.now() - 864e5));
  const chip = (on: boolean) => clsx(
    'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium border transition-colors active:scale-95',
    on ? 'bg-brand text-white border-brand' : 'bg-surface border-line text-ink/80 hover:bg-ink/5'
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ paddingBottom: kb.bottom || undefined }}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form
        style={kb.maxHeight ? { maxHeight: kb.maxHeight } : undefined}
        onSubmit={save}
        className="relative w-full sm:max-w-md bg-surface rounded-t-2xl sm:rounded-2xl shadow-soft max-h-[92dvh] overflow-y-auto overscroll-contain pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        aria-label="Quick add"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-ink/10 sm:hidden" />
        <div className="flex items-center justify-between px-3 sm:px-5 pt-2 sm:pt-4">
          <div className="inline-flex rounded-lg bg-ink/5 p-0.5 text-sm font-semibold" role="group" aria-label="Type">
            {(['expense', 'income'] as const).map((k) => (
              <button key={k} type="button" onClick={() => { setKind(k); setWhat(''); }} aria-pressed={kind === k}
                className={clsx('px-3 py-1 rounded-md', kind === k ? (k === 'expense' ? 'bg-expense text-white' : 'bg-income text-white') : 'text-muted')}>
                {k === 'expense' ? '− Spent' : '+ Received'}
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} className="p-2 -mr-2 rounded-lg hover:bg-ink/5" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="px-3 sm:px-5 pt-3 space-y-4">
          {/* Amount — keyboard opens straight away */}
          <label className="flex items-baseline gap-1 border-b-2 border-line focus-within:border-brand pb-1">
            <span className={clsx('amount text-3xl font-semibold', kind === 'expense' ? 'text-expense' : 'text-income')}>₹</span>
            <input
              ref={amountRef}
              autoFocus={!startVoice}
              inputMode="decimal"
              enterKeyHint="done"
              placeholder="0"
              value={amount}
              onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError(null); }}
              className={clsx('amount w-full bg-transparent text-4xl font-semibold outline-none placeholder:text-ink/20', kind === 'expense' ? 'text-expense' : 'text-income')}
              aria-label="Amount"
            />
            {canVoice && (
              <button type="button" onClick={toggleVoice} aria-pressed={listening}
                aria-label={listening ? 'Stop listening' : 'Speak the entry'}
                title='Speak it: "chai 20 cash"'
                className={clsx('relative shrink-0 self-center w-11 h-11 rounded-full flex items-center justify-center transition-colors',
                  listening ? 'bg-expense text-white' : 'bg-brand/10 text-brand hover:bg-brand/15')}>
                {listening && <span className="absolute inset-0 rounded-full bg-expense/40 animate-ping" />}
                {listening ? <Square size={16} className="relative" fill="currentColor" /> : <Mic size={20} />}
              </button>
            )}
          </label>
          {canVoice && (listening || heard) && (
            <div className="-mt-2 rounded-xl bg-brand/5 border border-brand/15 px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <span className={clsx('text-xs font-semibold', listening ? 'text-expense' : 'text-brand')}>{listening ? 'Listening…' : 'Heard'}</span>
                <span className="ml-auto flex gap-1">
                  {VOICE_LANGS.map((l) => (
                    <button key={l.code} type="button"
                      onClick={() => pickLang(l.code)}
                      className={clsx('text-[11px] px-2 py-0.5 rounded-full border', voiceLang === l.code ? 'bg-brand text-white border-brand' : 'border-line text-muted')}>{l.label}</button>
                  ))}
                </span>
              </div>
              <p className="mt-1 text-ink/90 break-words">{heard || <span className="text-muted">Say it like "chai 20 cash" or "petrol 500 UPI Lite"</span>}</p>
            </div>
          )}

          {/* What was it */}
          <div>
            <p className="label">{kind === 'expense' ? 'What for?' : 'From what?'}</p>
            <div className="flex gap-1.5 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap pb-1 [scrollbar-width:none]">
              {whatChips.map((w) => (
                <button key={w} type="button" onClick={() => setWhat(what === w ? '' : w)} className={chip(what === w)}>{w}</button>
              ))}
            </div>
            <input className="input mt-1.5 py-1.5" placeholder="or type it (optional)" value={what} onChange={(e) => setWhat(e.target.value)} aria-label="Description" />
          </div>

          {/* Paid from / received in */}
          <div>
            <p className="label">{kind === 'expense' ? 'Paid from' : 'Received in'}</p>
            <div className="flex gap-1.5 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap pb-1 [scrollbar-width:none]">
              {orderedAccounts.map((a) => (
                <button key={a.id} type="button" onClick={() => { setAccountId(a.id); setPickedByHand(true); }} className={clsx(chip(accountId === a.id), 'text-left leading-tight')}>
                  <span className="block">{a.name}</span>
                  <span className={clsx('block amount text-[10px]', accountId === a.id ? 'text-white/80' : 'text-muted')}>{formatMoney(Number(a.current_balance))}</span>
                </button>
              ))}
            </div>
          </div>

          {/* When */}
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setDate(today)} className={chip(date === today)}>Today</button>
            <button type="button" onClick={() => setDate(yesterday)} className={chip(date === yesterday)}>Yesterday</button>
            <DateInput className="flex-1" inputClassName="py-1.5" value={date} max={today} onChange={(v) => setDate(v || today)} />
          </div>

          {error && <p className="text-sm text-expense bg-expense/10 rounded-lg px-3 py-2">{error}</p>}

          <button type="submit" disabled={saving} className={clsx('btn w-full py-3 text-base text-white', kind === 'expense' ? 'bg-expense hover:bg-expense/90' : 'bg-income hover:bg-income/90')}>
            {saving ? 'Saving…' : amt ? `Save ${formatMoney(amt)}${account ? ` · ${account.name}` : ''}` : 'Save'}
          </button>
          <button type="button" onClick={moreDetails} className="w-full flex items-center justify-center gap-1 text-sm text-muted hover:text-ink pb-1">
            Add notes, tags or a bill photo <ChevronRight size={14} />
          </button>
        </div>
      </form>
    </div>
  );
}
