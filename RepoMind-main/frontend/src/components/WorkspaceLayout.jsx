import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import { IconSparkles, IconUpload } from './Icons';
import Sidebar from './Sidebar';

export function EmptyRepoPrompt({ title, description }) {
  const { loadDemoRepository } = useRepoContext();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [demoError, setDemoError] = useState('');

  const handleDemo = async () => {
    setLoadingDemo(true);
    setDemoError('');
    try {
      await loadDemoRepository();
    } catch (error) {
      setDemoError(error.message || 'Demo import failed. Check backend connectivity.');
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="empty-workspace-card">
      <div className="empty-icon-ring">
        <IconSparkles size={26} />
      </div>
      <h2>{title || 'No repository selected'}</h2>
      <p>
        {description ||
          'Upload a ZIP archive, connect a public GitHub repository, or load the built-in demo codebase to start exploring.'}
      </p>
      <div className="empty-workspace-actions">
        <Link to="/upload" className="btn btn-primary">
          <IconUpload size={16} />
          <span>Upload or Connect Repo</span>
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleDemo}
          disabled={loadingDemo}
        >
          <IconSparkles size={16} />
          <span>{loadingDemo ? 'Loading Demo...' : 'Load Demo Codebase'}</span>
        </button>
      </div>
      {demoError && <p role="alert">{demoError}</p>}
    </div>
  );
}

export default function WorkspaceLayout({ title, subtitle, actions, children }) {
  return (
    <div className="workspace-shell">
      <Sidebar />
      <div className="workspace-main">
        <header className="workspace-topbar">
          <div>
            <h1 className="workspace-title">{title}</h1>
            {subtitle && <p className="workspace-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="workspace-actions">{actions}</div>}
        </header>
        <main className="workspace-content">{children}</main>
      </div>
    </div>
  );
}
