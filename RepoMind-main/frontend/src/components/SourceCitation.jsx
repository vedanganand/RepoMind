import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import { IconCode } from './Icons';

export default function SourceCitation({ sources = [], repoId }) {
  const navigate = useNavigate();
  const { openFileInExplorer } = useRepoContext();

  if (!sources || sources.length === 0) return null;

  const handleOpenSource = (source) => {
    openFileInExplorer({
      repoId,
      filePath: source.file_path,
      startLine: source.start_line || 1,
      endLine: source.end_line || source.start_line || 1,
    });
    navigate('/explorer');
  };

  return (
    <div className="citations-block">
      <div className="citations-title">Grounded Sources ({sources.length})</div>
      <div className="citations-grid">
        {sources.map((source) => (
          <button
            key={`${source.source_id}-${source.file_path}-${source.start_line}`}
            type="button"
            className="citation-card"
            onClick={() => handleOpenSource(source)}
            title="Open in Code Explorer"
          >
            <div className="citation-card-top">
              <span className="citation-badge">{source.source_id}</span>
              <span className="citation-symbol">{source.symbol || 'module'}</span>
              {typeof source.score === 'number' && source.score > 0 && (
                <span className="citation-score" title="Cosine similarity, not confidence">
                  {source.score.toFixed(2)} similarity
                </span>
              )}
            </div>
            <div className="citation-path">
              <IconCode size={13} />
              <span>{source.file_path}</span>
              {source.start_line && (
                <span className="citation-lines">
                  L{source.start_line}
                  {source.end_line && source.end_line !== source.start_line
                    ? `–${source.end_line}`
                    : ''}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
