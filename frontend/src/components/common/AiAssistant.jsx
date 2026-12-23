import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { HiSparkles } from 'react-icons/hi2';
import { IoArrowUp, IoCloseOutline, IoRefresh, IoStop } from 'react-icons/io5';
import { api } from '../../config/api';
import { MAX_QUESTION, SUGGESTIONS, askAssistant, loadChat, saveChat } from '../../config/assistant';
import AssistantReply from './AssistantReply';

const isPhone = () => window.matchMedia('(max-width: 575.98px)').matches;

// What is kept of a message when the page reloads.
const stored = ({ role, content, cards, error, stopped }) => ({
  role,
  content,
  ...(cards?.length && { cards }),
  ...(error && { error }),
  ...(stopped && { stopped }),
});

// The "Ask AI" button and chat window, on every visitor page. It appears
// only when the server has the assistant turned on, and not on admin pages.
const AiAssistant = () => {
  const { pathname } = useLocation();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  // { role, content } plus, on replies: cards, status, pending, error, stopped
  const [messages, setMessages] = useState(loadChat);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const controllerRef = useRef(null);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);

  useEffect(() => {
    let live = true;
    api.get('/api/assistant/status').then((res) => {
      if (live) setEnabled(res.data?.data?.enabled === true);
    });
    return () => {
      live = false;
    };
  }, []);

  // Stop a running answer when the widget goes away.
  useEffect(() => () => controllerRef.current?.abort(), []);

  useEffect(() => {
    saveChat(messages.filter((message) => !message.pending).map(stored));
  }, [messages]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    // Back to the button that opened it, for keyboard users.
    setTimeout(() => launcherRef.current?.focus(), 0);
  }, []);

  // Following a link on a phone shows the page the chat was covering.
  const onNavigate = useCallback(() => {
    if (isPhone()) setOpen(false);
  }, []);

  const send = async (text) => {
    const question = text.trim().slice(0, MAX_QUESTION);
    if (!question || busy) return;
    const history = [
      ...messages.filter((message) => message.content),
      { role: 'user', content: question },
    ];
    const controller = new AbortController();
    controllerRef.current = controller;
    const replyId = `${Date.now()}-${Math.random()}`;
    setMessages([...history, { id: replyId, role: 'assistant', content: '', pending: true, status: 'Thinking…' }]);
    setInput('');
    setBusy(true);

    // Changes this reply; nothing happens if the chat was started over.
    const updateReply = (change) =>
      setMessages((list) => list.map((message) => (message.id === replyId ? { ...message, ...change(message) } : message)));
    try {
      await askAssistant(history, {
        signal: controller.signal,
        onEvent: (event) => {
          if (event.type === 'text') updateReply((reply) => ({ content: reply.content + event.text, status: null }));
          else if (event.type === 'rewind') updateReply((reply) => ({ content: reply.content.slice(0, -event.chars) }));
          else if (event.type === 'status') updateReply(() => ({ status: event.text }));
          else if (event.type === 'refusal') updateReply(() => ({ content: event.message, cards: [], status: null }));
          else if (event.type === 'properties') updateReply(() => ({ cards: event.items }));
        },
      });
      updateReply(() => ({ pending: false, status: null }));
    } catch (err) {
      updateReply(() =>
        controller.signal.aborted
          ? { pending: false, status: null, stopped: true }
          : { pending: false, status: null, error: err.message }
      );
    } finally {
      controllerRef.current = null;
      setBusy(false);
    }
  };

  const startOver = () => {
    controllerRef.current?.abort();
    setMessages([]);
    inputRef.current?.focus();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    }
  };

  // The box grows with the question, up to a few lines.
  const onInput = (event) => {
    const box = event.target;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 120)}px`;
  };

  if (!enabled || pathname.startsWith('/admin')) return null;

  if (!open) {
    return (
      <button
        ref={launcherRef}
        type="button"
        className="dh-ai-launcher"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <HiSparkles aria-hidden="true" />
        <span>Ask AI</span>
      </button>
    );
  }

  return (
    <section
      className="dh-ai-panel"
      role="dialog"
      aria-label="Quirex AI property assistant"
      onKeyDown={(event) => event.key === 'Escape' && close()}
    >
      <header className="dh-ai-head">
        <span className="dh-ai-avatar" aria-hidden="true"><HiSparkles /></span>
        <div className="dh-ai-title">
          <h2>Quirex AI</h2>
          <p>Property assistant</p>
        </div>
        <button type="button" className="dh-ai-icon-btn" onClick={startOver} disabled={!messages.length} aria-label="Start a new chat" title="New chat">
          <IoRefresh aria-hidden="true" />
        </button>
        <button type="button" className="dh-ai-icon-btn" onClick={close} aria-label="Close the assistant" title="Close">
          <IoCloseOutline aria-hidden="true" />
        </button>
      </header>

      <div className="dh-ai-body" ref={bodyRef} aria-live="polite">
        {messages.length === 0 ? (
          <div className="dh-ai-welcome">
            <span className="dh-ai-avatar dh-ai-avatar-lg" aria-hidden="true"><HiSparkles /></span>
            <h3>Hi! I'm Quirex AI</h3>
            <p>Tell me the area, budget and size you have in mind and I'll find matching listings. I can also explain prices and work out EMIs.</p>
            <div className="dh-ai-suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" className="dh-ai-chip" onClick={() => send(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message, index) =>
            message.role === 'user' ? (
              <div key={index} className="dh-ai-msg dh-ai-msg-user">{message.content}</div>
            ) : (
              <div key={index} className="dh-ai-msg dh-ai-msg-bot" aria-busy={message.pending ? 'true' : undefined}>
                {message.content && <AssistantReply text={message.content} cards={message.cards} onNavigate={onNavigate} />}
                {message.pending && message.status && (
                  <p className="dh-ai-status">
                    <span className="dh-ai-dots" aria-hidden="true"><i /><i /><i /></span>
                    {message.status}
                  </p>
                )}
                {message.stopped && <p className="dh-ai-muted">Stopped.</p>}
                {message.error && <p className="dh-ai-error" role="alert">{message.error}</p>}
              </div>
            )
          )
        )}
      </div>

      <form
        className="dh-ai-form"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          maxLength={MAX_QUESTION}
          onChange={(event) => setInput(event.target.value)}
          onInput={onInput}
          onKeyDown={onKeyDown}
          placeholder="Ask about homes, prices, EMI…"
          aria-label="Your question"
        />
        {busy ? (
          <button type="button" className="dh-ai-send" onClick={() => controllerRef.current?.abort()} aria-label="Stop the answer">
            <IoStop aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="dh-ai-send" disabled={!input.trim()} aria-label="Send">
            <IoArrowUp aria-hidden="true" />
          </button>
        )}
      </form>
      <p className="dh-ai-note">AI can make mistakes. Check the details on the listing.</p>
    </section>
  );
};

export default AiAssistant;
