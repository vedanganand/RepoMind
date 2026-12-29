import React, { useEffect, useRef, useState } from 'react';
import { useRepoContext } from '../context/RepoContext';
import ChatMessage from './ChatMessage';
import { IconRefresh, IconSend, IconSparkles, IconTrash } from './Icons';

const SUGGESTED_QUESTIONS = [
  'Where is the login authentication implemented and how does it work?',
  'Summarize the architecture, main entry points, and core modules of this codebase.',
  'How do the different modules depend on each other?',
  'Which functions or classes handle validation and error handling?',
];

export default function ChatBox({ repo }) {
  const {
    chatHistories,
    sendChatQuestion,
    clearChatHistory,
    syncRepositoryToBackend,
    syncingRepoIds,
  } = useRepoContext();

  const [input, setInput] = useState('');
  const [topK, setTopK] = useState(6);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const messages = chatHistories[repo.id] || [];
  const isSyncing = Boolean(syncingRepoIds[repo.id]);
  const isIndexed = Boolean(repo.indexStatus?.indexed);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const question = input;
    setInput('');
    setSending(true);
    try {
      await sendChatQuestion(repo.id, question, topK);
    } finally {
      setSending(false);
    }
  };

  const handlePromptClick = async (prompt) => {
    if (sending) return;
    setSending(true);
    try {
      await sendChatQuestion(repo.id, prompt, topK);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="chatbox-container">
      <div className="chatbox-header">
        <div>
          <div className="chatbox-title-row">
            <IconSparkles size={18} />
            <h2>Ask RepoMind AI</h2>
            <span className="pill-code">{repo.id}</span>
          </div>
          <p className="muted-text">
            Grounded Retrieval-Augmented Generation over indexed code chunks with clickable{' '}
            <code>[S1]</code> source citations.
          </p>
        </div>

        <div className="chatbox-controls">
          <label className="topk-control">
            <span>Top-K</span>
            <select
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="select-compact"
            >
              <option value={4}>4</option>
              <option value={6}>6</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
            </select>
          </label>

          {!isIndexed && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isSyncing}
              onClick={() => syncRepositoryToBackend(repo)}
            >
              <IconRefresh size={14} />
              <span>{isSyncing ? 'Indexing...' : 'Sync to FAISS'}</span>
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => clearChatHistory(repo.id)}
              title="Clear conversation"
            >
              <IconTrash size={14} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {!isIndexed && (
        <div className="inline-banner banner-warning">
          <span>
            <strong>Index Status:</strong> {repo.indexStatus?.message || 'Not yet synced to backend FAISS store.'}{' '}
            Click <strong>Sync to FAISS</strong> so <code>POST /api/questions/ask</code> can retrieve chunks.
          </span>
        </div>
      )}

      <div className="chat-scroll-area">
        {messages.length === 0 ? (
          <div className="chat-empty-state">
            <div className="empty-icon-ring">
              <IconSparkles size={24} />
            </div>
            <h3>Ask anything about {repo.name}</h3>
            <p>
              Instead of manually reading {repo.totalFiles} files and {repo.totalSymbols}{' '}
              symbols, ask a direct question and jump straight to the cited lines.
            </p>
            <div className="suggested-prompts">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="suggested-prompt-btn"
                  onClick={() => handlePromptClick(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat-messages-list">
            {messages.map((msg) => (
              <ChatMessage key={msg.id} message={msg} repoId={repo.id} />
            ))}
            {sending && (
              <div className="chat-message chat-message-assistant">
                <div className="chat-avatar">RM</div>
                <div className="chat-bubble chat-loading-bubble">
                  <span className="typing-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Searching FAISS chunks & generating grounded explanation...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <form className="chat-input-bar" onSubmit={handleSubmit}>
        <input
          type="text"
          className="chat-input"
          aria-label="Repository question"
          placeholder={`Ask a question about ${repo.name} (e.g., "Where is login authentication implemented?")`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!input.trim() || sending}
        >
          <IconSend size={16} />
          <span>{sending ? 'Thinking...' : 'Ask'}</span>
        </button>
      </form>
    </div>
  );
}
