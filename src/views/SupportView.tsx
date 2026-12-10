import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  LifeBuoy,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import type { SupportTicketCategory, SupportTicketPriority } from '../shared/types.ts';

interface FaqItem {
  id: string;
  topic: 'wallet' | 'apk' | 'games' | 'multiplayer' | 'security';
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq_apk',
    topic: 'apk',
    question: 'Android mobile par DHOOM APK kaise download aur install karein?',
    answer:
      'Lobby mein "Download Android APK" button par tap karein (jab Admin ne APK upload kiya ho) ya "Install Instant App (PWA)" use karein. Android Settings mein "Install unknown apps" allow karke .apk file open karein — SHA-256 checksum download modal mein verify kiya ja sakta hai.',
  },
  {
    id: 'faq_wallet',
    topic: 'wallet',
    question: 'Virtual Coins kaise milte hain aur kya inhe cash mein withdraw kiya ja sakta hai?',
    answer:
      'Naye account par 0 coins se shuruat hoti hai. Aap Free Practice mode mein bina coins ke khel sakte hain ya Admin dwara virtual coins credit karaye ja sakte hain. Sabhi coins sirf non-transferable entertainment credits hain — koi real-money wagering ya cash withdrawal enabled nahi hai.',
  },
  {
    id: 'faq_prediction',
    topic: 'games',
    question: 'Colour Prediction, Number Pulse aur Andar Bahar rounds kaise settle hote hain?',
    answer:
      'Har 40-second round mein SHA-256 seed commitment publish hota hai aur sabhi connected players ko backend se ek hi verified result milta hai. Result lock hone par HMAC-signed receipt ke saath coins wallet mein credit hote hain.',
  },
  {
    id: 'faq_multiplayer',
    topic: 'multiplayer',
    question: 'Private room code banakar doston ke saath kaise khelein?',
    answer:
      'Candy Crush 2P ya Football Champions mein upar diye gaye Multiplayer Room Bar se "Create 2P Room" click karein. Generated 6-character code apne friend ko share karein taaki woh "Join Room" se seedha connect ho sakein.',
  },
  {
    id: 'faq_security',
    topic: 'security',
    question: 'Agar game disconnect ho jaye ya coin balance mismatch ho toh kya karein?',
    answer:
      'Sabhi match results HMAC-SHA256 server receipts se verify hote hain aur disconnect hone par WebSocket automatically reconnect hota hai. Kisi coin correction ya technical issue ke liye neeche Support Ticket raise karein — Admin audit log check karke reply aur refund credit de sakte hain.',
  },
];

const CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  wallet: 'Virtual Wallet & Coins',
  gameplay: 'Gameplay & Match Issue',
  apk_install: 'Android APK / Mobile Install',
  tournament: 'Tournaments & Standings',
  account: 'Account & Sign-In',
  bug_report: 'Bug Report / Feedback',
};

export function SupportView() {
  const { user, openAuthModal, supportTickets, submitSupportTicket, markTicketResolved, showToast } =
    usePlatform();

  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string>('faq_apk');

  const [category, setCategory] = useState<SupportTicketCategory>('gameplay');
  const [priority, setPriority] = useState<SupportTicketPriority>('medium');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.question.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
    );
  }, [faqQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      showToast('Please sign in first to track your support ticket.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await submitSupportTicket({ category, priority, subject, message });
      setSubject('');
      setMessage('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit support ticket.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="rounded-2xl border border-emerald-900/60 bg-[#091c13] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold text-emerald-400">
              24x7 Player Assistance · Official Admin Desk
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold text-white sm:text-3xl">
              Help & Support Center
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">
              Instant answers for Android APK installation, virtual coin rules, multiplayer matchmaking, or raise a tracked ticket directly to the DHOOM Admin team.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] px-4 py-3">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              <p className="mt-1.5 font-semibold text-white">APK Guide</p>
              <p className="text-[11px] text-slate-400">Android & PWA</p>
            </div>
            <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] px-4 py-3">
              <Wallet className="h-4 w-4 text-amber-300" />
              <p className="mt-1.5 font-semibold text-white">Coin Desk</p>
              <p className="text-[11px] text-slate-400">Wallet &amp; Refunds</p>
            </div>
            <div className="rounded-xl border border-emerald-900/60 bg-[#06150e] px-4 py-3">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <p className="mt-1.5 font-semibold text-white">Fair Play</p>
              <p className="text-[11px] text-slate-400">Server Verified</p>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Searchable Help & FAQ Accordion */}
        <section className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-base font-semibold text-white">Quick Help & FAQs</h2>
            </div>
            <span className="font-mono text-xs text-slate-400">{filteredFaqs.length} guides</span>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder="Search APK, coins, prediction, rooms..."
              className="w-full rounded-lg border border-emerald-800/60 bg-[#05120c] py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-2.5">
            {filteredFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="overflow-hidden rounded-xl border border-emerald-900/60 bg-[#06150e]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen ? '' : faq.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-semibold text-white hover:bg-slate-800/40"
                  >
                    <span>{faq.question}</span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="border-t border-emerald-900/60 px-4 py-3 text-xs leading-relaxed text-slate-300">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
            {filteredFaqs.length === 0 && (
              <p className="py-4 text-center text-xs text-slate-400">
                No matching FAQ found. Submit a support ticket on the right!
              </p>
            )}
          </div>
        </section>

        {/* Right: Raise a Support Ticket */}
        <section className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5 lg:col-span-6">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-amber-300" />
            <h2 className="font-display text-base font-semibold text-white">Submit a Support Request</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Report bugs, request virtual coin audit corrections, or ask for Android APK help.
          </p>

          {!user ? (
            <div className="mt-5 rounded-xl border border-emerald-900/60 bg-[#06150e] p-6 text-center">
              <LifeBuoy className="mx-auto h-8 w-8 text-emerald-400" />
              <p className="mt-2.5 text-sm font-semibold text-white">Sign in to Submit & Track Tickets</p>
              <p className="mt-1 text-xs text-slate-400">
                Signing in links your support ticket directly to your account ID so Admins can reply and resolve issues faster.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('google')}
                className="mt-4 rounded-lg bg-emerald-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Log In (Google / Mobile OTP / Email)
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-slate-300">Topic Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                  >
                    {(Object.keys(CATEGORY_LABELS) as SupportTicketCategory[]).map((key) => (
                      <option key={key} value={key}>
                        {CATEGORY_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300">Priority Level</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                    className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="low">Low — General Question</option>
                    <option value="medium">Medium — Match / Wallet Help</option>
                    <option value="high">High — Urgent Issue</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300">Subject</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Need help installing Android APK or Coin check"
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300">Describe Your Issue</label>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share match room code, game name, device model, or screenshot details..."
                  className="mt-1 w-full rounded-lg border border-emerald-800/60 bg-[#05120c] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Sending Ticket...' : 'Submit Support Ticket'}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Player's Tracked Tickets */}
      {user && (
        <section className="rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-white">Your Support Tickets</h2>
            <span className="font-mono text-xs text-emerald-400">{supportTickets.length} total</span>
          </div>

          {supportTickets.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">
              You have not opened any support tickets yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {supportTickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-emerald-900/60 bg-[#06150e] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">{t.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-400">{CATEGORY_LABELS[t.category] || t.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-400 uppercase">{t.priority}</span>
                    </div>
                    <span
                      className={`font-mono font-semibold uppercase ${
                        t.status === 'resolved'
                          ? 'text-emerald-400'
                          : t.status === 'in_progress'
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    >
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="mt-2 leading-relaxed text-slate-300">{t.message}</p>

                  {t.adminReply && (
                    <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                      <p className="font-mono text-[11px] font-semibold text-emerald-300">
                        Admin Reply ({t.repliedBy || 'Support Team'})
                      </p>
                      <p className="mt-1 text-slate-100">{t.adminReply}</p>
                    </div>
                  )}

                  {t.status !== 'resolved' && (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void markTicketResolved(t.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
