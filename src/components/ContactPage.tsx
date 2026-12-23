import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Instagram,
  Mail,
  MessageSquare,
  Send,
} from 'lucide-react';
import { PageHeader } from './PageHeader';

const CONTACT_EMAIL = 'mrhorroryt672@gmail.com';
const CONTACT_INSTAGRAM = 'mohammadsalim___';
const CONTACT_INSTAGRAM_URL = `https://www.instagram.com/${CONTACT_INSTAGRAM}`;

export function ContactPage() {
  const [copiedKey, setCopiedKey] = useState<'email' | 'ig' | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentOk, setSentOk] = useState(false);

  const handleCopy = async (key: 'email' | 'ig', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError('Clipboard access denied.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSentOk(false);

    if (!name.trim() || !email.trim() || message.trim().length < 5) {
      setError('Please enter your name, a valid email address, and a message (min 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit your message.');
      setSentOk(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Mail}
        title="Contact Support"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Email Card */}
        <div className="snap-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]">
              <Mail className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--muted)]">
                Direct Email
              </div>
              <div className="mt-0.5 text-sm sm:text-base font-bold text-[var(--text)] break-all">
                {CONTACT_EMAIL}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="snap-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
            >
              <Mail className="h-3.5 w-3.5" />
              Send Email
            </a>
            <button
              type="button"
              onClick={() => void handleCopy('email', CONTACT_EMAIL)}
              className="snap-secondary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              {copiedKey === 'email' ? (
                <Check className="h-3.5 w-3.5 text-[var(--green)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'email' ? 'Copied' : 'Copy Email'}
            </button>
          </div>
        </div>

        {/* Instagram Card */}
        <div className="snap-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-rose-500/25 bg-rose-500/12 text-rose-600 dark:text-rose-400">
              <Instagram className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--muted)]">
                Instagram
              </div>
              <div className="mt-0.5 text-sm sm:text-base font-bold text-[var(--text)] break-all">
                @{CONTACT_INSTAGRAM}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={CONTACT_INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="snap-primary-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap min-h-[38px]"
            >
              <Instagram className="h-3.5 w-3.5" />
              Open Instagram
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => void handleCopy('ig', CONTACT_INSTAGRAM)}
              className="snap-secondary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              {copiedKey === 'ig' ? (
                <Check className="h-3.5 w-3.5 text-[var(--green)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'ig' ? 'Copied' : 'Copy Handle'}
            </button>
          </div>
        </div>
      </div>

      {/* Direct Contact Form persisted to Cloud SQL */}
      <section className="snap-card p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <MessageSquare className="h-4 w-4 text-[var(--accent2)]" />
          <h2 className="text-base font-bold text-[var(--text)]">Send a Message Directly</h2>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-semibold text-[var(--muted)] mb-1.5">
                Your Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mohammad Salim"
                className="snap-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="block text-xs font-semibold text-[var(--muted)] mb-1.5">
                Your Email
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="snap-input w-full px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="contact-subject" className="block text-xs font-semibold text-[var(--muted)] mb-1.5">
              Subject (optional)
            </label>
            <input
              id="contact-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Feature request, feedback, or support"
              className="snap-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="contact-message" className="block text-xs font-semibold text-[var(--muted)] mb-1.5">
              Message
            </label>
            <textarea
              id="contact-message"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your message here..."
              className="snap-input w-full px-3.5 py-2.5 text-sm resize-y"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {sentOk && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs font-semibold text-[var(--green)]"
            >
              Message sent and saved! We will get back to you soon.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="snap-primary-btn px-6 py-2.5 text-sm inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 min-h-[42px]"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </section>
    </div>
  );
}
