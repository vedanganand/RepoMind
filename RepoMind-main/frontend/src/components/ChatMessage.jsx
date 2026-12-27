import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import SourceCitation from './SourceCitation';

function renderInlineWithCitations(text, sourcesMap, onSelectSource) {
  const parts = text.split(/(\[S\d+\]|`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    const citationMatch = part.match(/^\[(S\d+)\]$/);
    if (citationMatch) {
      const sourceId = citationMatch[1];
      const source = sourcesMap.get(sourceId);
      if (source) {
        return (
          <button
            key={idx}
            type="button"
            className="inline-citation-btn"
            onClick={() => onSelectSource(source)}
            title={`${source.file_path} (L${source.start_line || 1})`}
          >
            {part}
          </button>
        );
      }
      return (
        <span key={idx} className="inline-citation-tag">
          {part}
        </span>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAnswer({ content, sources, repoId }) {
  const navigate = useNavigate();
  const { openFileInExplorer } = useRepoContext();

  const sourcesMap = new Map((sources || []).map((s) => [s.source_id, s]));
  const handleSelectSource = (source) => {
    openFileInExplorer({
      repoId,
      filePath: source.file_path,
      startLine: source.start_line || 1,
      endLine: source.end_line || source.start_line || 1,
    });
    navigate('/explorer');
  };

  // Split out fenced code blocks first
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="message-formatted">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const codeBody = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;
          return (
            <pre key={segIdx} className="chat-code-block">
              {lang && <div className="chat-code-lang">{lang}</div>}
              <code>{codeBody}</code>
            </pre>
          );
        }

        const lines = segment.split(/\r?\n/);
        return (
          <div key={segIdx} className="chat-text-segment">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lineIdx} className="chat-spacer" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lineIdx} className="chat-heading">
                    {renderInlineWithCitations(
                      trimmed.slice(4),
                      sourcesMap,
                      handleSelectSource
                    )}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
                const body = trimmed.replace(/^#{1,3}\s+/, '');
                return (
                  <h3 key={lineIdx} className="chat-heading">
                    {renderInlineWithCitations(body, sourcesMap, handleSelectSource)}
                  </h3>
                );
              }
              if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
                return (
                  <div key={lineIdx} className="chat-list-item">
                    {renderInlineWithCitations(trimmed, sourcesMap, handleSelectSource)}
                  </div>
                );
              }
              return (
                <p key={lineIdx} className="chat-paragraph">
                  {renderInlineWithCitations(line, sourcesMap, handleSelectSource)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default function ChatMessage({ message, repoId }) {
  const isUser = message.role === 'user';

  return (
    <div
      className={`chat-message ${isUser ? 'chat-message-user' : 'chat-message-assistant'} ${
        message.isError ? 'chat-message-error' : ''
      }`}
    >
      <div className="chat-avatar">{isUser ? 'You' : 'RM'}</div>
      <div className="chat-bubble">
        <div className="chat-bubble-meta">
          <span>{isUser ? 'Developer' : 'RepoMind AI'}</span>
          {message.timestamp && (
            <span>
              {new Date(message.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
        {isUser ? (
          <p className="chat-paragraph">{message.content}</p>
        ) : (
          <FormattedAnswer
            content={message.content}
            sources={message.sources}
            repoId={repoId}
          />
        )}
        {!isUser && message.sources && message.sources.length > 0 && (
          <SourceCitation sources={message.sources} repoId={repoId} />
        )}
      </div>
    </div>
  );
}
