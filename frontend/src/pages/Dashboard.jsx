import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  IconChat,
  IconCode,
  IconGitHub,
  IconGraph,
  IconRefresh,
  IconTrash,
  IconUpload,
} from '../components/Icons';
import WorkspaceLayout, { EmptyRepoPrompt } from '../components/WorkspaceLayout';
import { useRepoContext } from '../context/RepoContext';

export default function Dashboard() {
  const navigate = useNavigate();
  const {
    repositories,
    activeRepoId,
    setActiveRepoId,
    syncRepositoryToBackend,
    refreshIndexStatus,
    removeRepository,
    syncingRepoIds,
  } = useRepoContext();

  const totalFiles = repositories.reduce((sum, r) => sum + (r.totalFiles || 0), 0);
  const totalSymbols = repositories.reduce((sum, r) => sum + (r.totalSymbols || 0), 0);
  const totalChunks = repositories.reduce((sum, r) => sum + (r.totalChunks || 0), 0);
  const indexedRepos = repositories.filter((r) => r.indexStatus?.indexed).length;

  const openSection = (repoId, path) => {
    setActiveRepoId(repoId);
    navigate(path);
  };

  return (
    <WorkspaceLayout
      title="Dashboard"
      subtitle="Overview of uploaded repositories, structural parsing metrics, and backend FAISS index status."
      actions={
        <Link to="/upload" className="btn btn-primary btn-sm">
          <IconUpload size={15} />
          <span>Add Repository</span>
        </Link>
      }
    >
      <div className="metrics-grid">
        <div className="metric-card">
          <span className="metric-label">Repositories Loaded</span>
          <strong className="metric-value">{repositories.length}</strong>
          <span className="metric-hint">{indexedRepos} synced to FAISS</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Source Files Scanned</span>
          <strong className="metric-value">{totalFiles}</strong>
          <span className="metric-hint">Filtered &amp; language-tagged</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Functions &amp; Classes</span>
          <strong className="metric-value">{totalSymbols}</strong>
          <span className="metric-hint">Extracted for Code Explorer</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Semantic Code Chunks</span>
          <strong className="metric-value">{totalChunks}</strong>
          <span className="metric-hint">Ready for RAG retrieval</span>
        </div>
      </div>

      {repositories.length === 0 ? (
        <EmptyRepoPrompt
          title="Your RepoMind dashboard is ready"
          description="Upload a ZIP archive, connect a public GitHub repo, or load the sample codebase to see analysis metrics and ask AI questions."
        />
      ) : (
        <div className="repo-list-grid">
          {repositories.map((repo) => {
            const isActive = repo.id === activeRepoId;
            const isSyncing = Boolean(syncingRepoIds[repo.id]);
            const topLangs = Object.entries(repo.languageBreakdown || {})
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4);

            return (
              <div
                key={repo.id}
                className={`repo-card ${isActive ? 'repo-card-active' : ''}`}
              >
                <div className="repo-card-header">
                  <div>
                    <div className="repo-card-title-row">
                      <h3>{repo.name}</h3>
                      {isActive && <span className="pill-active">Active</span>}
                      <span className="pill-source">
                        {repo.sourceType === 'github' && <IconGitHub size={12} />}
                        <span>{repo.sourceType}</span>
                      </span>
                    </div>
                    <div className="repo-card-id mono">{repo.id}</div>
                  </div>

                  <span
                    className={`status-badge status-${
                      repo.indexStatus?.state || 'pending'
                    }`}
                  >
                    {repo.indexStatus?.indexed
                      ? `FAISS Indexed (${repo.indexStatus.chunk_count})`
                      : repo.indexStatus?.state === 'syncing'
                      ? 'Indexing...'
                      : repo.indexStatus?.state === 'offline'
                      ? 'Local Only (API Offline)'
                      : 'Pending Sync'}
                  </span>
                </div>

                <div className="repo-card-stats">
                  <div>
                    <strong>{repo.totalFiles}</strong>
                    <span>Files</span>
                  </div>
                  <div>
                    <strong>{repo.totalSymbols}</strong>
                    <span>Symbols</span>
                  </div>
                  <div>
                    <strong>{repo.totalChunks}</strong>
                    <span>Chunks</span>
                  </div>
                  <div>
                    <strong>{repo.graph?.edges?.length || 0}</strong>
                    <span>Dependencies</span>
                  </div>
                </div>

                {topLangs.length > 0 && (
                  <div className="lang-tags-row">
                    {topLangs.map(([lang, count]) => (
                      <span key={lang} className="lang-pill">
                        {lang} ({count})
                      </span>
                    ))}
                  </div>
                )}

                {repo.indexStatus?.message && (
                  <p className="repo-status-note">{repo.indexStatus.message}</p>
                )}

                <div className="repo-card-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => openSection(repo.id, '/chat')}
                  >
                    <IconChat size={14} />
                    <span>AI Chat</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openSection(repo.id, '/explorer')}
                  >
                    <IconCode size={14} />
                    <span>Explorer</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openSection(repo.id, '/graph')}
                  >
                    <IconGraph size={14} />
                    <span>Graph</span>
                  </button>

                  <div className="repo-card-util-btns">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={isSyncing}
                      onClick={() => syncRepositoryToBackend(repo)}
                      title="Re-index chunks with FastAPI backend"
                    >
                      <IconRefresh size={14} />
                      <span>{isSyncing ? 'Syncing...' : 'Sync'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => refreshIndexStatus(repo.id)}
                      title="Check GET /api/repositories/{repo_id}/index-status"
                    >
                      Status
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-danger-ghost"
                      onClick={() => removeRepository(repo.id)}
                      title="Remove repository"
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </WorkspaceLayout>
  );
}
