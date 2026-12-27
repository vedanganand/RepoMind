import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import {
  IconChat,
  IconCode,
  IconDashboard,
  IconGraph,
  IconLogo,
  IconRefresh,
  IconUpload,
} from './Icons';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: IconDashboard },
  { to: '/upload', label: 'Repository Upload', icon: IconUpload },
  { to: '/chat', label: 'AI Chat', icon: IconChat },
  { to: '/explorer', label: 'Code Explorer', icon: IconCode },
  { to: '/graph', label: 'Dependency Graph', icon: IconGraph },
];

export default function Sidebar() {
  const {
    repositories,
    activeRepo,
    setActiveRepoId,
    backendHealth,
    refreshBackendHealth,
  } = useRepoContext();

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <Link to="/" className="brand-link">
          <span className="brand-badge">
            <IconLogo size={20} />
          </span>
          <span className="brand-text">
            RepoMind <span className="brand-tag">AI</span>
          </span>
        </Link>
        <Link to="/" className="sidebar-home-link" title="Back to Landing Page">
          Landing
        </Link>
      </div>

      <div className="sidebar-repo-box">
        <label className="sidebar-label" htmlFor="active-repo-select">
          Active Repository
        </label>
        {repositories.length > 0 ? (
          <select
            id="active-repo-select"
            className="repo-select"
            value={activeRepo?.id || ''}
            onChange={(e) => setActiveRepoId(e.target.value)}
          >
            {repositories.map((repo) => (
              <option key={repo.id} value={repo.id}>
                {repo.name} ({repo.totalFiles} files)
              </option>
            ))}
          </select>
        ) : (
          <div className="sidebar-empty-repo">No repository loaded yet</div>
        )}

        {activeRepo && (
          <div className="sidebar-repo-meta">
            <span
              className={`status-badge status-${activeRepo.indexStatus?.state || 'pending'}`}
            >
              {activeRepo.indexStatus?.indexed
                ? `Indexed (${activeRepo.indexStatus.chunk_count})`
                : activeRepo.indexStatus?.state === 'syncing'
                ? 'Indexing...'
                : 'Local Analyzed'}
            </span>
            <span className="meta-muted">{activeRepo.totalSymbols} symbols</span>
          </div>
        )}
      </div>

      <nav className="sidebar-nav">
        <div className="sidebar-label">Workspace</div>
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `sidebar-link ${isActive ? 'active' : ''}`
            }
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className={`backend-status-card health-${backendHealth.status}`}>
          <div className="backend-status-top">
            <span className="health-dot" />
            <strong>
              {backendHealth.status === 'online'
                ? 'FastAPI Connected'
                : ['checking','connecting'].includes(backendHealth.status)
                ? 'Checking API...'
                : backendHealth.status === 'reconnecting' ? 'Reconnecting...' : backendHealth.status === 'degraded' ? 'FastAPI Degraded' : 'FastAPI Offline'}
            </strong>
            <button
              type="button"
              className="icon-btn"
              onClick={refreshBackendHealth}
              title="Retry Connection" aria-label="Retry Connection"
            >
              <IconRefresh size={13} />
            </button>
          </div>
          <p className="backend-status-detail">{backendHealth.message}</p>
        </div>
      </div>
    </aside>
  );
}
