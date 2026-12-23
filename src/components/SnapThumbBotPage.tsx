import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp,
  Bot,
  Check,
  Copy,
  ImagePlus,
  Link2,
  LogIn,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { FREE_PLAN_LIMITS, validateClientImageFile } from '../config/planLimits';
import { SITE_COPY, type SiteLanguage } from '../config/i18n';
import { authFetch } from '../lib/firebase';
import type { HandoffImageAsset, PlanUsage } from '../types';

interface SnapThumbBotPageProps {
  isAuthenticated: boolean;
  planUsage: PlanUsage | null;
  language?: SiteLanguage;
  onSignIn: () => void;
  onUsageUpdated: (next: PlanUsage) => void;
  handoffAsset?: HandoffImageAsset | null;
  onClearHandoff?: () => void;
}

type FocusMode = 'general' | 'ctr' | 'titles' | 'design';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageDataUrl?: string;
  imageName?: string;
  videoUrlAttached?: string;
  streaming?: boolean;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionResultEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [subIndex: number]: {
        transcript: string;
      };
    };
  };
}

const FOCUS_MODES: { id: FocusMode; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'ctr', label: 'CTR Audit' },
  { id: 'titles', label: 'Titles & SEO' },
  { id: 'design', label: 'Design Fix' },
];

const STARTER_CARDS = [
  {
    title: 'Critique my thumbnail CTR',
    prompt: 'Analyze this thumbnail and tell me 3 concrete ways to make it get more clicks (CTR).',
  },
  {
    title: '5 viral YouTube titles & tags',
    prompt: 'Give me 5 clickable YouTube titles, a short hook, and 12 SEO tags for a video about: ',
  },
  {
    title: 'Mobile text & color check',
    prompt: 'Check the text size, contrast, and colors on this thumbnail for mobile viewers.',
  },
  {
    title: '20-sec video intro hook',
    prompt: 'Write a natural, high-retention 20-second YouTube intro hook for my video about: ',
  },
];

const QUICK_IMAGE_PROMPTS = [
  'Rate this thumbnail out of 10 and tell me what to fix',
  'Suggest 5 better hook titles for this thumbnail',
  'Check mobile readability & contrast tips',
];

const FOLLOW_UP_CHIPS = [
  'Give 5 more title ideas',
  'Rewrite shorter for mobile',
  'Suggest 10 YouTube tags',
];

function renderInlineFormatting(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-[var(--text)]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="rounded-md bg-[var(--panel2)] border border-[var(--line)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--accent2)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function CodeBlockWithCopy({ codeText }: { codeText: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)]">
      <div className="flex items-center justify-between border-b border-[var(--line)] bg-[var(--panel2)] px-3 py-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
          Snippet
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)] cursor-pointer transition-colors"
        >
          {copied ? <Check className="h-3 w-3 text-[var(--green)]" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs sm:text-[13px] text-[var(--text)] leading-relaxed">
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const cleaned = line.trim();
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(cleaned);
}

function BotFormattedReply({ text, streaming }: { text: string; streaming?: boolean }) {
  const rawLines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let tableRows: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol
          key={`ol-${blockKey++}`}
          className="list-decimal pl-5 space-y-2 text-[15px] text-[var(--text-secondary)] leading-[1.7]"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${blockKey++}`}
          className="list-disc pl-5 space-y-2 text-[15px] text-[var(--text-secondary)] leading-[1.7]"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>,
      );
    }
    listItems = [];
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const rows = tableRows.filter((line) => !isMarkdownTableSeparator(line));
    if (rows.length > 0) {
      const headers = parseTableRow(rows[0]);
      const bodyRows = rows.slice(1).map(parseTableRow);
      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--panel)]"
        >
          <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
            <thead className="border-b border-[var(--line)] bg-[var(--panel2)]">
              <tr>
                {headers.map((head, idx) => (
                  <th key={idx} className="px-3.5 py-2.5 font-bold text-[var(--text)]">
                    {renderInlineFormatting(head)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {bodyRows.map((cells, rIdx) => (
                <tr key={rIdx} className="hover:bg-[var(--panel2)]/50">
                  {cells.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                      {renderInlineFormatting(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    }
    tableRows = [];
  };

  const flushCode = () => {
    if (codeLines.length === 0) return;
    blocks.push(<CodeBlockWithCopy key={`code-${blockKey++}`} codeText={codeLines.join('\n')} />);
    codeLines = [];
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      flushList();
      flushTable();
      if (inCodeBlock) {
        flushCode();
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      flushList();
      tableRows.push(trimmed);
      continue;
    } else if (tableRows.length > 0) {
      flushTable();
    }

    if (!trimmed) {
      flushList();
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push(
        <h3
          key={`h-${blockKey++}`}
          className="pt-2 font-display text-base sm:text-[17px] font-bold text-[var(--text)]"
        >
          {renderInlineFormatting(headingMatch[1])}
        </h3>,
      );
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listOrdered) flushList();
      listOrdered = false;
      listItems.push(bulletMatch[1]);
      continue;
    }

    const numMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (listItems.length > 0 && !listOrdered) flushList();
      listOrdered = true;
      listItems.push(numMatch[1]);
      continue;
    }

    flushList();
    blocks.push(
      <p key={`p-${blockKey++}`} className="text-[15px] text-[var(--text-secondary)] leading-[1.7]">
        {renderInlineFormatting(trimmed)}
      </p>,
    );
  }
  flushList();
  flushTable();
  if (inCodeBlock) flushCode();

  return (
    <div data-no-translate="true" className="space-y-3 break-words">
      {blocks.length > 0 ? (
        blocks
      ) : (
        <span className="text-sm font-bold text-[var(--muted)]">Thinking...</span>
      )}
      {streaming && (
        <span
          aria-hidden="true"
          className="inline-block h-4 w-1.5 translate-y-0.5 rounded-sm bg-[var(--accent2)] animate-pulse ml-1"
        />
      )}
    </div>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function SnapThumbBotPage({
  isAuthenticated,
  planUsage,
  language = 'en',
  onSignIn,
  onUsageUpdated,
  handoffAsset,
  onClearHandoff,
}: SnapThumbBotPageProps) {
  const copy = SITE_COPY[language]?.bot ?? SITE_COPY.en.bot;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [focusMode, setFocusMode] = useState<FocusMode>('general');
  const [attachedImageUrl, setAttachedImageUrl] = useState<string>('');
  const [attachedImageName, setAttachedImageName] = useState<string>('');
  const [ytInputOpen, setYtInputOpen] = useState(false);
  const [attachedVideoUrl, setAttachedVideoUrl] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [canRetryLast, setCanRetryLast] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isSendingRef = useRef(false);
  const retryPayloadRef = useRef<{
    text: string;
    imageDataUrl: string;
    imageName: string;
    videoUrlAttached: string;
  } | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const dailyLimit = planUsage?.aiScansLimit ?? FREE_PLAN_LIMITS.aiScansPerDay;
  const dailyUsed = planUsage?.aiScansUsed ?? 0;
  const dailyRemaining = Math.max(0, dailyLimit - dailyUsed);

  useEffect(() => {
    if (messages.length > 0) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, streaming]);

  // Auto-grow flagship ChatGPT/Gemini style textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(240, Math.max(84, el.scrollHeight));
    el.style.height = `${nextHeight}px`;
  }, [prompt]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore mic stop errors
      }
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!handoffAsset) return;
    let active = true;
    (async () => {
      try {
        let file = handoffAsset.file;
        if (!file && handoffAsset.url) {
          const res = await fetch(handoffAsset.url);
          const blob = await res.blob();
          file = new File([blob], handoffAsset.name || 'thumbnail.jpg', {
            type: blob.type || 'image/jpeg',
          });
        }
        if (file && active) {
          const validationErr = await validateClientImageFile(file);
          if (validationErr) {
            setError(validationErr);
          } else {
            const dataUrl = await fileToDataUrl(file);
            if (!active) return;
            setAttachedImageUrl(dataUrl);
            setAttachedImageName(handoffAsset.name || file.name);
            setAttachedVideoUrl('');
            setYtInputOpen(false);
            setError(null);
            textareaRef.current?.focus();
          }
        }
      } catch {
        if (active) setError('Could not attach thumbnail. Please upload it manually.');
      } finally {
        onClearHandoff?.();
      }
    })();
    return () => {
      active = false;
    };
  }, [handoffAsset, onClearHandoff]);

  const stopVoiceInput = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;
    setIsListening(false);
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      stopVoiceInput();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    setError(null);
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = language === 'hi' ? 'hi-IN' : 'en-US';
      rec.onresult = (event) => {
        let addition = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            addition += res[0].transcript + ' ';
          }
        }
        if (addition.trim()) {
          setPrompt((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${addition.trim()}`);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };
      rec.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setError('Microphone permission unavailable in this browser.');
      setIsListening(false);
    }
  };

  const attachFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const validationErr = await validateClientImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setAttachedImageUrl(dataUrl);
      setAttachedImageName(file.name);
      setAttachedVideoUrl('');
      setYtInputOpen(false);
      textareaRef.current?.focus();
    } catch {
      setError('Could not read the selected image file.');
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void attachFile(file);
          break;
        }
      }
    }
  };

  const handleNewChat = () => {
    stopVoiceInput();
    if (streaming) {
      abortRef.current?.abort();
      setStreaming(false);
    }
    isSendingRef.current = false;
    retryPayloadRef.current = null;
    setCanRetryLast(false);
    setMessages([]);
    setPrompt('');
    setAttachedImageUrl('');
    setAttachedImageName('');
    setAttachedVideoUrl('');
    setYtInputOpen(false);
    setError(null);
  };

  const handleCopyReply = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const executeStream = async (
    historySnapshot: ChatMessage[],
    assistantMsgId: string,
    clearComposerAfterSuccess: boolean,
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await authFetch('/api/bot/chat', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          preferredLanguage: language,
          focusMode,
          messages: historySnapshot.map((m) => ({
            role: m.role,
            text: m.text,
            ...(m.imageDataUrl ? { imageDataUrl: m.imageDataUrl } : {}),
            ...(m.videoUrlAttached ? { videoIdOrUrl: m.videoUrlAttached } : {}),
          })),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'SnapThumb Bot could not reply right now.');
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let assembled = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const chunk of events) {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          const payload = JSON.parse(jsonStr) as {
            type: 'delta' | 'done' | 'error';
            text?: string;
            error?: string;
            usage?: PlanUsage;
          };

          if (payload.type === 'delta' && payload.text) {
            assembled += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: assembled } : m)),
            );
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Bot stream interrupted.');
          } else if (payload.type === 'done') {
            if (payload.usage) onUsageUpdated(payload.usage);
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, streaming: false } : m)),
      );
      if (clearComposerAfterSuccess) {
        retryPayloadRef.current = null;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, text: m.text || '(Response stopped)', streaming: false }
              : m,
          ),
        );
        retryPayloadRef.current = null;
      } else {
        const errMsg = err instanceof Error ? err.message : 'Unable to reach SnapThumb Bot.';
        setError(errMsg);
        setCanRetryLast(Boolean(retryPayloadRef.current));
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId || Boolean(m.text)));
      }
    } finally {
      abortRef.current = null;
      isSendingRef.current = false;
      setStreaming(false);
    }
  };

  const sendMessage = async (
    overrideText?: string,
    retryPayload?: {
      text: string;
      imageDataUrl: string;
      imageName: string;
      videoUrlAttached: string;
    },
  ) => {
    if (isSendingRef.current || streaming) return;
    stopVoiceInput();

    const text = (retryPayload?.text ?? overrideText ?? prompt).trim();
    const imgUrl = retryPayload ? retryPayload.imageDataUrl : attachedImageUrl;
    const imgName = retryPayload ? retryPayload.imageName : attachedImageName;
    const ytUrl = (retryPayload ? retryPayload.videoUrlAttached : attachedVideoUrl).trim();

    if (!text && !imgUrl && !ytUrl) {
      setError('Type a question, upload an image, or attach a YouTube link.');
      return;
    }
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    if (planUsage && planUsage.aiScansRemaining <= 0) {
      setError(
        `Daily Free Plan limit reached (${dailyLimit}/${dailyLimit} messages used today). Resets at 00:00 UTC.`,
      );
      return;
    }

    isSendingRef.current = true;
    setError(null);
    setCanRetryLast(false);
    retryPayloadRef.current = {
      text,
      imageDataUrl: imgUrl,
      imageName: imgName,
      videoUrlAttached: ytUrl,
    };

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    const userMessage: ChatMessage = {
      id: userMsgId,
      role: 'user',
      text: text || (ytUrl ? `Review YouTube thumbnail: ${ytUrl}` : 'Analyze this image'),
      ...(imgUrl ? { imageDataUrl: imgUrl, imageName: imgName } : {}),
      ...(ytUrl ? { videoUrlAttached: ytUrl } : {}),
    };

    const baseMessages =
      retryPayload && messages.length > 0 && messages[messages.length - 1]?.role === 'user'
        ? messages.slice(0, -1)
        : messages;
    const historySnapshot = [...baseMessages, userMessage];
    setMessages([
      ...historySnapshot,
      { id: assistantMsgId, role: 'assistant', text: '', streaming: true },
    ]);

    if (!overrideText && !retryPayload) setPrompt('');
    setAttachedImageUrl('');
    setAttachedImageName('');
    setAttachedVideoUrl('');
    setYtInputOpen(false);
    setStreaming(true);

    await executeStream(historySnapshot, assistantMsgId, true);
  };

  const handleRegenerateReply = async (assistantIndex: number) => {
    if (isSendingRef.current || streaming) return;
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    if (planUsage && planUsage.aiScansRemaining <= 0) {
      setError(
        `Daily Free Plan limit reached (${dailyLimit}/${dailyLimit} messages used today). Resets at 00:00 UTC.`,
      );
      return;
    }

    const historyUpToPrompt = messages.slice(0, assistantIndex);
    if (historyUpToPrompt.length === 0) return;

    isSendingRef.current = true;
    setError(null);
    setCanRetryLast(false);
    const assistantMsgId = `a-${Date.now() + 1}`;
    setMessages([
      ...historyUpToPrompt,
      { id: assistantMsgId, role: 'assistant', text: '', streaming: true },
    ]);
    setStreaming(true);

    await executeStream(historyUpToPrompt, assistantMsgId, true);
  };

  const lastMessage = messages[messages.length - 1];
  const showFollowUps =
    !streaming && lastMessage?.role === 'assistant' && Boolean(lastMessage.text);

  return (
    <div className="mx-auto flex w-full max-w-[980px] flex-col min-h-[calc(100dvh-10.5rem)] justify-between">
      {/* Minimal Latest-AI Top Bar with Focus Modes */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3.5 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white"
            style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}
          >
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1
              translate="no"
              data-no-translate="true"
              className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--text)] truncate"
            >
              SnapThumb Bot
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Focus Mode Segmented Switcher */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--panel2)] p-1">
            {FOCUS_MODES.map((m) => {
              const active = focusMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFocusMode(m.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {isAuthenticated ? (
            <span className="px-2 text-xs font-mono font-bold tabular-nums text-[var(--muted)]">
              <strong className="text-[var(--accent2)]">{dailyRemaining}</strong> / {dailyLimit}
            </span>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="snap-primary-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
            >
              <LogIn className="h-3.5 w-3.5" />
              {copy.signInBtn}
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              className="snap-secondary-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
            >
              <Plus className="h-3.5 w-3.5" />
              {copy.newChat}
            </button>
          )}
        </div>
      </div>

      {/* Spacious Open Conversation Canvas (No Card Around AI Output) */}
      <div className="flex-1 flex flex-col">
        {messages.length === 0 ? (
          <div className="my-auto py-8 sm:py-14 space-y-8">
            <div className="text-center space-y-2.5 max-w-xl mx-auto">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
                {copy.welcomeTitle}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-3xl mx-auto">
              {STARTER_CARDS.map((card) => (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => {
                    setPrompt(card.prompt);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3.5 text-left transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--panel2)] cursor-pointer"
                >
                  <div className="text-sm font-bold text-[var(--text)]">{card.title}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div aria-live="polite" className="space-y-7 pb-6">
            {messages.map((msg, idx) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] sm:max-w-[72%] space-y-2.5 rounded-2xl rounded-tr-sm border border-[var(--line-strong)] bg-[var(--panel2)] px-4 py-3 text-[var(--text)]">
                    {msg.imageDataUrl && (
                      <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-black/40 max-w-xs">
                        <img
                          src={msg.imageDataUrl}
                          alt={msg.imageName || 'Uploaded image'}
                          className="max-h-52 w-full object-contain"
                        />
                      </div>
                    )}
                    {msg.videoUrlAttached && (
                      <div
                        data-no-translate="true"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-mono text-[var(--accent2)] max-w-full truncate"
                      >
                        <Link2 className="h-3 w-3 shrink-0" />
                        <span className="truncate">{msg.videoUrlAttached}</span>
                      </div>
                    )}
                    <p
                      data-no-translate="true"
                      className="text-[15px] whitespace-pre-wrap break-words leading-relaxed"
                    >
                      {msg.text}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3.5 sm:gap-4">
                  <div
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white mt-0.5 ${
                      msg.streaming && !msg.text ? 'animate-pulse' : ''
                    }`}
                    style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}
                  >
                    <Bot className="h-4 w-4" />
                  </div>

                  {/* Unboxed Clean AI Output — No Card or Border */}
                  <div className="min-w-0 flex-1 space-y-3 pt-0.5">
                    <BotFormattedReply text={msg.text} streaming={msg.streaming} />

                    {!msg.streaming && msg.text && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyReply(msg.id, msg.text)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--muted)] hover:bg-[var(--panel2)] hover:text-[var(--text)] cursor-pointer transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--green)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>

                        <button
                          type="button"
                          disabled={streaming}
                          onClick={() => void handleRegenerateReply(idx)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--muted)] hover:bg-[var(--panel2)] hover:text-[var(--text)] cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Regenerate
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}

            {showFollowUps && (
              <div className="flex flex-wrap items-center gap-2 pl-11">
                {FOLLOW_UP_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="snap-secondary-btn px-3 py-1.5 text-xs font-bold hover:border-[var(--accent-border)] hover:text-[var(--accent2)] cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Sticky Spacious Flagship AI Composer Dock */}
      <div className="sticky bottom-[calc(4.6rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 pt-4 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/95 to-transparent">
        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-300"
          >
            <span className="min-w-0 break-words">{error}</span>
            <div className="flex items-center gap-2 shrink-0">
              {canRetryLast && retryPayloadRef.current && !streaming && (
                <button
                  type="button"
                  onClick={() =>
                    retryPayloadRef.current && void sendMessage(undefined, retryPayloadRef.current)
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-bold hover:bg-rose-500/25 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setCanRetryLast(false);
                }}
                aria-label="Dismiss error"
                className="p-1 hover:opacity-80 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {!isAuthenticated && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2.5 text-xs">
            <span className="font-bold text-[var(--text)]">
              {copy.signInPrompt} ({dailyLimit} messages/day included).
            </span>
            <button
              type="button"
              onClick={onSignIn}
              className="snap-primary-btn px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              {copy.signInBtn}
            </button>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void attachFile(dropped);
          }}
          className={`rounded-3xl border bg-[var(--panel)] p-3 sm:p-4 shadow-[var(--shadow-elevated)] transition-colors space-y-3 ${
            dragOver
              ? 'border-[var(--accent2)] ring-2 ring-[var(--accent2)]/30 bg-[var(--accent-soft)]'
              : 'border-[var(--line-strong)] focus-within:border-[var(--accent2)]'
          }`}
        >
          {/* Quick prompt suggestions when image is staged */}
          {attachedImageUrl && (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_IMAGE_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => void sendMessage(qp)}
                  disabled={streaming}
                  className="snap-secondary-btn px-3 py-1.5 text-xs font-bold cursor-pointer hover:border-[var(--accent-border)]"
                >
                  {qp}
                </button>
              ))}
            </div>
          )}

          {/* Staged Attachment Preview */}
          {(attachedImageUrl || ytInputOpen || attachedVideoUrl) && (
            <div className="flex flex-wrap items-center gap-2.5">
              {attachedImageUrl && (
                <div className="inline-flex items-center gap-2.5 rounded-2xl border border-[var(--accent-border)] bg-[var(--panel2)] p-1.5 pr-3">
                  <img
                    src={attachedImageUrl}
                    alt={attachedImageName || 'Attached thumbnail'}
                    className="h-12 w-20 rounded-xl object-cover bg-black/40 shrink-0"
                  />
                  <div className="min-w-0 max-w-[180px]">
                    <div
                      data-no-translate="true"
                      className="text-xs font-bold text-[var(--text)] truncate"
                    >
                      {attachedImageName || 'Attached image'}
                    </div>
                    <div className="text-[11px] font-bold text-[var(--muted)]">Image ready</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachedImageUrl('');
                      setAttachedImageName('');
                    }}
                    aria-label="Remove attached image"
                    className="grid h-7 w-7 place-items-center rounded-lg text-[var(--muted)] hover:text-rose-500 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {ytInputOpen && (
                <div className="flex flex-1 min-w-[220px] items-center gap-2">
                  <input
                    type="text"
                    value={attachedVideoUrl}
                    onChange={(e) => setAttachedVideoUrl(e.target.value)}
                    placeholder="Paste YouTube URL or 11-char ID..."
                    className="snap-input flex-1 px-3.5 py-2 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setYtInputOpen(false);
                      setAttachedVideoUrl('');
                    }}
                    aria-label="Cancel YouTube attachment"
                    className="snap-secondary-btn grid h-9 w-9 place-items-center cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Spacious Prompt Box */}
          <textarea
            ref={textareaRef}
            rows={2}
            value={prompt}
            onPaste={handlePaste}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!streaming) void sendMessage();
              }
            }}
            placeholder={copy.promptPlaceholder}
            className="w-full min-h-[84px] max-h-[240px] resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none"
          />

          {/* Bottom Composer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--line)]/70">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                onChange={(e) => {
                  void attachFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload image or thumbnail"
                aria-label="Upload image"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel2)] px-3 text-xs font-bold text-[var(--text)] hover:border-[var(--accent-border)] hover:text-[var(--accent2)] cursor-pointer transition-colors"
              >
                <ImagePlus className="h-4 w-4 text-[var(--accent2)]" />
                <span>Add image</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setYtInputOpen((v) => !v);
                  setAttachedImageUrl('');
                  setAttachedImageName('');
                }}
                title="Attach YouTube video thumbnail by URL"
                aria-label="Attach YouTube link"
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer transition-colors ${
                  ytInputOpen
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent2)]'
                    : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Link2 className="h-4 w-4" />
                <span className="hidden sm:inline">YouTube link</span>
              </button>

              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title={isListening ? 'Stop voice dictation' : 'Voice prompt (Speech to Text)'}
                  aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer transition-colors ${
                    isListening
                      ? 'border-rose-500/60 bg-rose-500/15 text-rose-500 animate-pulse'
                      : 'border-[var(--line)] bg-[var(--panel2)] text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span className="hidden sm:inline">{isListening ? 'Listening...' : 'Voice'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden md:inline text-[11px] font-bold text-[var(--muted)]">
                Ctrl+V paste image · Enter to send
              </span>
              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Stop generating"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendMessage()}
                  aria-label="Send message"
                  className="snap-primary-btn inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer"
                >
                  <span>Send</span>
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
