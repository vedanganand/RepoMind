import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import {
  IconArrowRight,
  IconChat,
  IconCode,
  IconDashboard,
  IconGitHub,
  IconGraph,
  IconImpact,
  IconSparkles,
  IconUpload,
} from '../components/Icons';
import Navbar from '../components/Navbar';

const FEATURES = [
  {
    icon: IconUpload,
    title: 'ZIP, GitHub & Folder Ingestion',
    description:
      'Upload a ZIP archive, connect any public GitHub URL, or scan a local folder. Automatically filters noise like node_modules and .git.',
    to: '/upload',
  },
  {
    icon: IconDashboard,
    title: 'Repository & Index Dashboard',
    description:
      'Monitor parsed files, extracted symbols, language breakdown, and live FAISS vector index status across every loaded repository.',
    to: '/dashboard',
  },
  {
    icon: IconChat,
    title: 'Grounded AI Codebase Chat',
    description:
      'Ask architectural or debugging questions in plain English. Powered by local Sentence Transformers embeddings, FAISS, and Gemini with [S1] citations.',
    to: '/chat',
  },
  {
    icon: IconCode,
    title: 'Interactive Code Explorer',
    description:
      'Browse repository folder trees, inspect line-numbered source code, jump directly to cited lines, and review functions, classes, and imports.',
    to: '/explorer',
  },
  {
    icon: IconGraph,
    title: 'Module Dependency Graph',
    description:
      'Visualize how files and modules import each other in an interactive directed graph with pan, zoom, and module filtering.',
    to: '/graph',
  },
  {
    icon: IconImpact,
    title: 'Change-Impact Blast Radius',
    description:
      'Select any file to trace direct and transitive downstream dependents before refactoring so nothing breaks unexpectedly.',
    to: '/graph',
  },
];

export default function Home() {
  const navigate = useNavigate();
  const { loadDemoRepository } = useRepoContext();
  const [launchingDemo, setLaunchingDemo] = useState(false);
  const [demoError, setDemoError] = useState('');

  const handleTryDemo = async () => {
    setLaunchingDemo(true);
    setDemoError('');
    try {
      await loadDemoRepository();
      navigate('/chat');
    } catch (error) {
      setDemoError(error.message || 'Demo import failed. Check the backend connection.');
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <div className="landing-page">
      <Navbar />
      <main>
      <section className="hero-section">
        <div className="hero-glow" />
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <IconSparkles size={14} />
              <span>AI-Powered Codebase Intelligence Engine</span>
            </div>
            <h1 className="hero-title">
              Understand any codebase in minutes,{' '}
              <span className="gradient-text">not weeks.</span>
            </h1>
            <p className="hero-description">
              RepoMind ingests Python software projects, maps source symbols
              and internal module imports, and lets developers ask direct questions backed
              by grounded source citations.
            </p>
            <div className="hero-cta-row">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={handleTryDemo}
                disabled={launchingDemo}
              >
                <IconSparkles size={17} />
                <span>
                  {launchingDemo ? 'Loading Demo Repo...' : 'Try Live Demo Repo'}
                </span>
              </button>
              <Link to="/upload" className="btn btn-secondary btn-lg">
                <IconUpload size={17} />
                <span>Upload ZIP or GitHub</span>
              </Link>
              <Link to="/dashboard" className="btn btn-ghost btn-lg">
                <span>Dashboard</span>
                <IconArrowRight size={16} />
              </Link>
            </div>

            {demoError && <p role="alert" className="inline-banner banner-error">{demoError}</p>}
            <div className="hero-stats-strip">
              <div>
                <strong>AST + Chunking</strong>
                <span>Python repositories</span>
              </div>
              <div>
                <strong>FAISS + Gemini</strong>
                <span>Semantic search + grounded RAG</span>
              </div>
              <div>
                <strong>Graph + Impact</strong>
                <span>Directed imports &amp; blast radius</span>
              </div>
            </div>
          </div>

          <div className="hero-preview-card">
            <div className="preview-window-bar">
              <span className="dot red" />
              <span className="dot amber" />
              <span className="dot green" />
              <span className="preview-title">Illustrative preview — auth-service</span>
            </div>
            <div className="preview-body">
              <div className="preview-prompt">
                <span className="preview-badge">Manager Question</span>
                <p>
                  “Find where the login authentication is implemented and explain how
                  it works.”
                </p>
              </div>
              <div className="preview-answer">
                <div className="preview-answer-head">
                  <span className="brand-dot-sm">RM</span>
                  <span>RepoMind AI</span>
                </div>
                <p>
                  Login requests enter through <code>handle_login</code>{' '}
                  <span className="inline-citation-tag">[S1]</span>, which delegates
                  credential verification to <code>AuthService.authenticate</code>{' '}
                  <span className="inline-citation-tag">[S2]</span>. Passwords are
                  checked via PBKDF2-HMAC-SHA256 before issuing a signed bearer token{' '}
                  <span className="inline-citation-tag">[S3]</span>.
                </p>
                <div className="preview-citations">
                  <span>[S1] api/auth_routes.py • L5–16</span>
                  <span>[S2] auth/login_service.py • L19–24</span>
                  <span>[S3] auth/jwt_tokens.py • L10–19</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="problem" className="landing-section section-alt">
        <div className="container">
          <div className="section-header">
            <span className="section-kicker">The Problem</span>
            <h2>500+ files shouldn&apos;t take days of manual grep.</h2>
            <p>
              When onboarding onto a legacy application spanning multiple folders,
              APIs, databases, and auth layers, reading files one by one slows
              every engineer down.
            </p>
          </div>
          <div className="comparison-grid">
            <div className="comparison-card card-muted">
              <h3>Without RepoMind</h3>
              <ul>
                <li>Manually searching hundreds of files across nested folders</li>
                <li>Guessing which module implements auth, DB, or validation</li>
                <li>Risking silent regressions without knowing module dependents</li>
              </ul>
            </div>
            <div className="comparison-card card-highlight">
              <h3>With RepoMind</h3>
              <ul>
                <li>Ask natural-language questions and get exact file &amp; line citations</li>
                <li>Inspect functions, classes, and source code in one workspace</li>
                <li>Trace module dependencies and blast radius before editing code</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="landing-section">
        <div className="container">
          <div className="section-header">
            <span className="section-kicker">Capabilities</span>
            <h2>Everything you need in one developer workspace</h2>
            <p>
              Organised with a persistent sidebar so you can jump seamlessly
              between ingestion, AI chat, code exploration, and dependency graphs.
            </p>
          </div>
          <div className="features-grid">
            {FEATURES.map(({ icon: Icon, title, description, to }) => (
              <Link key={title} to={to} className="feature-card">
                <div className="feature-icon">
                  <Icon size={20} />
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className="feature-link">
                  Open section <IconArrowRight size={14} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="workflow" className="landing-section section-alt">
        <div className="container">
          <div className="section-header">
            <span className="section-kicker">Architecture Pipeline</span>
            <h2>From raw repository to grounded answers in 4 steps</h2>
          </div>
          <div className="pipeline-grid">
            <div className="pipeline-step">
              <span className="step-num">01</span>
              <h3>Ingest &amp; Scan</h3>
              <p>Upload a ZIP, connect GitHub, or select a folder to filter and chunk source files.</p>
            </div>
            <div className="pipeline-step">
              <span className="step-num">02</span>
              <h3>Embed &amp; Index</h3>
              <p>Sentence Transformers (`all-MiniLM-L6-v2`) embeds chunks into persistent per-repo FAISS stores.</p>
            </div>
            <div className="pipeline-step">
              <span className="step-num">03</span>
              <h3>Map Intelligence</h3>
              <p>Extract functions, classes, import edges, and downstream blast-radius graphs.</p>
            </div>
            <div className="pipeline-step">
              <span className="step-num">04</span>
              <h3>Ask &amp; Verify</h3>
              <p>Query Gemini RAG and click any <code>[S1]</code> citation to inspect the exact lines.</p>
            </div>
          </div>
        </div>
      </section>

      </main>
      <footer className="landing-footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <strong>RepoMind</strong> — AI Codebase Intelligence Engine
          </div>
          <div className="footer-links">
            <Link to="/dashboard">Dashboard</Link>
            <Link to="/upload">Upload Repository</Link>
            <Link to="/chat">AI Chat</Link>
            <Link to="/explorer">Code Explorer</Link>
            <Link to="/graph">Dependency Graph</Link>
          </div>
          <div className="footer-note">
            <IconGitHub size={15} />
            <span>FastAPI + FAISS + Gemini + React</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
