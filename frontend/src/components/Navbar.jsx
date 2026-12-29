import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import { IconArrowRight, IconLogo } from './Icons';

export default function Navbar() {
  const { backendHealth, repositories } = useRepoContext();
  const location = useLocation();
  const isLanding = location.pathname === '/';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand-link">
          <span className="brand-badge">
            <IconLogo size={20} />
          </span>
          <span className="brand-text">
            RepoMind <span className="brand-tag">AI</span>
          </span>
        </Link>

        <nav className="navbar-links">
          {isLanding ? (
            <>
              <a href="#problem" className="nav-anchor">
                Why RepoMind
              </a>
              <a href="#features" className="nav-anchor">
                Features
              </a>
              <a href="#workflow" className="nav-anchor">
                How It Works
              </a>
            </>
          ) : (
            <Link to="/" className="nav-anchor">
              Home
            </Link>
          )}
          <Link to="/dashboard" className="nav-anchor">
            Dashboard {repositories.length > 0 ? `(${repositories.length})` : ''}
          </Link>
        </nav>

        <div className="navbar-actions">
          <div
            className={`health-pill health-${backendHealth.status}`}
            title={backendHealth.message}
          >
            <span className="health-dot" />
            <span>
              {backendHealth.status === 'online'
                ? 'API Online'
                : ['checking','connecting'].includes(backendHealth.status)
                ? 'Checking API'
                : backendHealth.status === 'reconnecting' ? 'API Reconnecting' : backendHealth.status === 'degraded' ? 'API Degraded' : 'API Offline'}
            </span>
          </div>
          <Link to="/dashboard" className="btn btn-primary btn-sm">
            <span>Open Workspace</span>
            <IconArrowRight size={15} />
          </Link>
        </div>
      </div>
    </header>
  );
}
