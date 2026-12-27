import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import {
  analyzeRepositoryFiles,
  shouldIncludeFilePath,
  slugifyRepoId,
} from '../utils/repoAnalyzer';
import { extractTextFilesFromZip } from '../utils/zipParser';
import { getApiErrorMessage, getGitHubHealth } from '../services/api';
import { IconFolder, IconGitHub, IconSparkles, IconUpload } from './Icons';

export default function RepositoryUpload({ onSuccess }) {
  const navigate = useNavigate();
  const { addRepository, loadDemoRepository, uploadRepositoryToBackend, importGitHubToBackend } = useRepoContext();

  const [activeTab, setActiveTab] = useState('zip'); // 'zip' | 'github' | 'folder'
  const [repoNameOverride, setRepoNameOverride] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [githubBranch, setGithubBranch] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const zipInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const githubController = useRef(null);
  const githubBusy = useRef(false);
  const [githubPreview, setGithubPreview] = useState(null);
  const [githubStatus, setGithubStatus] = useState(null);

  const finalizeRepo = async ({ name, sourceType, sourceUrl, rawFiles }) => {
    if (!rawFiles.length) {
      throw new Error(
        'No supported source code files (.py, .js, .jsx, .ts, .tsx, .java, .go, .cpp, etc.) were found.'
      );
    }
    setProgressMsg(`Analyzing ${rawFiles.length} files, symbols & dependency graph...`);
    const finalName = repoNameOverride.trim() || name;
    const analyzed = {
      name: finalName,
      sourceType,
      sourceUrl,
      files: rawFiles,
    };
    setProgressMsg('Parsing Python and indexing with FastAPI...');
    const imported = await addRepository(analyzed, { autoSync: true });
    setRepoNameOverride('');
    setProgressMsg('');
    if (onSuccess) {
      onSuccess(imported);
    } else {
      navigate('/dashboard');
    }
  };

  const handleZipFile = async (file) => {
    if (!file || busy) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setErrorMsg('Please select a valid .zip archive.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setProgressMsg(`Uploading ${file.name} to the Python backend...`);
    try {
      const repo = await uploadRepositoryToBackend(file, (percent) => {
        setProgressMsg(`Uploading repository: ${percent}%`);
      });
      setProgressMsg(`Indexed ${repo.totalChunks} Python code chunks...`);
      if (onSuccess) onSuccess(repo);
      else navigate('/dashboard');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to upload and index Python repository.');
      setProgressMsg('');
    } finally {
      setBusy(false);
    }
  };

  const handleFolderSelect = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;
    setBusy(true);
    setErrorMsg('');
    setProgressMsg(`Scanning ${selected.length} local files...`);
    try {
      const firstRel = selected[0].webkitRelativePath || selected[0].name;
      const rootFolder = firstRel.includes('/') ? firstRel.split('/')[0] : 'local-repo';
      const rawFiles = [];

      for (const file of selected) {
        const rel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
        const stripped = rel.startsWith(`${rootFolder}/`)
          ? rel.slice(rootFolder.length + 1)
          : rel;
        if (!shouldIncludeFilePath(stripped) || file.size > 1024 * 1024) continue;
        const content = await file.text();
        rawFiles.push({ path: stripped, content, size: file.size });
      }

      await finalizeRepo({
        name: rootFolder,
        sourceType: 'folder',
        sourceUrl: rootFolder,
        rawFiles,
      });
    } catch (err) {
      setErrorMsg(err.message || 'Failed to read selected folder.');
      setProgressMsg('');
    } finally {
      setBusy(false);
    }
  };

  const handleGitHubSubmit = async (event) => {
    event.preventDefault();
    if (githubBusy.current) return;
    githubBusy.current=true;
    setBusy(true); setErrorMsg(''); setGithubPreview(null);
    setProgressMsg('Connecting to backend GitHub importer...');
    const controller=new AbortController(); githubController.current=controller;
    try {
      const repo=await importGitHubToBackend(githubUrl.trim(), githubBranch.trim(), {
        signal:controller.signal,
        onProgress:job=>{setProgressMsg(job.stage); if(job.preview) setGithubPreview(job.preview);},
      });
      if(onSuccess) onSuccess(repo); else navigate('/dashboard');
    } catch(error) {setErrorMsg(getApiErrorMessage(error, 'GitHub import failed. Upload a ZIP as an alternative.'));}
    finally {
      githubBusy.current=false; setBusy(false); setProgressMsg(''); githubController.current=null;
      getGitHubHealth().then(setGithubStatus).catch(()=>{});
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    setErrorMsg('');
    setProgressMsg('Loading sample authentication codebase & indexing...');
    try {
      const demo = await loadDemoRepository();
      setProgressMsg('');
      if (onSuccess) {
        onSuccess(demo);
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load demo repository.');
      setProgressMsg('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="upload-wrapper">
      <div className="upload-tabs">
        <button
          type="button"
          className={`upload-tab ${activeTab === 'zip' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('zip');
            setErrorMsg('');
          }}
        >
          <IconUpload size={16} />
          <span>Upload ZIP Archive</span>
        </button>
        <button
          type="button"
          className={`upload-tab ${activeTab === 'github' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('github');
            getGitHubHealth().then(setGithubStatus).catch(()=>{});
            setErrorMsg('');
          }}
        >
          <IconGitHub size={16} />
          <span>Connect GitHub</span>
        </button>
        <button
          type="button"
          className={`upload-tab ${activeTab === 'folder' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('folder');
            setErrorMsg('');
          }}
        >
          <IconFolder size={16} />
          <span>Local Folder</span>
        </button>
      </div>

      <div className="upload-card">
        {activeTab === 'folder' && <div className="form-group">
          <label className="form-label" htmlFor="repo-name-override">
            Repository ID / Display Name (optional)
          </label>
          <input
            id="repo-name-override"
            type="text"
            className="text-input"
            placeholder="Auto-detected from ZIP filename or GitHub repo"
            value={repoNameOverride}
            onChange={(e) => setRepoNameOverride(e.target.value)}
            disabled={busy}
          />
        </div>}

        {activeTab === 'zip' && (
          <div
            className={`dropzone ${dragActive ? 'dropzone-active' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              handleZipFile(file);
            }}
            onClick={() => !busy && zipInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (!busy && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                zipInputRef.current?.click();
              }
            }}
          >
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              hidden
              onChange={(e) => handleZipFile(e.target.files?.[0])}
            />
            <div className="dropzone-icon">
              <IconUpload size={28} />
            </div>
            <h2>Drop your repository .zip file here</h2>
            <p>
              Or click to browse. RepoMind filters out <code>node_modules</code>,{' '}
              <code>.git</code>, and build folders, uploads the archive to FastAPI, parses Python with AST,
              and indexes chunks in the FAISS vector store.
            </p>
            <span className="btn btn-primary btn-sm">Choose .zip File</span>
          </div>
        )}

        {activeTab === 'github' && (
          <form onSubmit={handleGitHubSubmit} className="github-form">
            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label" htmlFor="github-url-input">
                  Public GitHub Repository URL or <code>owner/repo</code>
                </label>
                <input
                  id="github-url-input"
                  type="text"
                  className="text-input"
                  placeholder="https://github.com/tiangolo/fastapi or pallets/flask"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  disabled={busy}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="github-branch-input">
                  Branch (optional)
                </label>
                <input
                  id="github-branch-input"
                  type="text"
                  className="text-input"
                  placeholder="Auto-detect default branch"
                  value={githubBranch}
                  onChange={(e) => setGithubBranch(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
            <p className="muted-text">
              FastAPI downloads one GitHub archive, parses Python locally, and indexes it in FAISS. Public access is supported without a token when GitHub permits it. ZIP upload is always available.
            </p>
            {githubStatus && <p role="status">GitHub authentication: {githubStatus.configured ? 'backend token configured' : 'public unauthenticated'}. Last quota remaining: {githubStatus.quota?.['x-ratelimit-remaining'] ?? 'not verified'}.{(githubStatus.retry_until || githubStatus.quota?.['x-ratelimit-reset']) && <span> Reset: {new Date(Number(githubStatus.retry_until || githubStatus.quota['x-ratelimit-reset']) * 1000).toLocaleString()}.</span>}</p>}
            {githubPreview && <p role="status">{githubPreview.full_name} — default branch: {githubPreview.default_branch}; selected branch: {githubPreview.branch}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <IconGitHub size={16} />
              <span>{busy ? 'Importing...' : 'Connect & Analyze Repository'}</span>
            </button>
            {busy && <button type="button" className="btn btn-secondary" onClick={()=>githubController.current?.abort()}>Cancel import</button>}
            {!busy && errorMsg && <button type="submit" className="btn btn-secondary">Retry import</button>}
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>setActiveTab('zip')}>Upload ZIP instead</button>
          </form>
        )}

        {activeTab === 'folder' && (
          <div
            className="dropzone"
            onClick={() => !busy && folderInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') folderInputRef.current?.click();
            }}
          >
            <input
              ref={folderInputRef}
              type="file"
              webkitdirectory=""
              directory=""
              multiple
              hidden
              onChange={(e) => handleFolderSelect(e.target.files)}
            />
            <div className="dropzone-icon">
              <IconFolder size={28} />
            </div>
            <h2>Select a local project folder</h2>
            <p>
              Great for quickly testing local directories such as{' '}
              <code>sample_repositories/python_demo</code> without zipping first.
            </p>
            <span className="btn btn-primary btn-sm">Browse Folder</span>
          </div>
        )}

        {progressMsg && (
          <div className="inline-banner banner-info" role="status">
            <span className="spinner-sm" />
            <span>{progressMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="inline-banner banner-error" role="alert">
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="upload-demo-footer">
          <div>
            <strong>Want to test RepoMind immediately?</strong>
            <p className="muted-text">
              Load our built-in multi-module Python authentication repository (
              <code>auth/login_service.py</code>, <code>jwt_tokens.py</code>,{' '}
              <code>user_store.py</code>, <code>api/auth_routes.py</code>).
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLoadDemo}
            disabled={busy}
          >
            <IconSparkles size={15} />
            <span>Load Demo Codebase</span>
          </button>
        </div>
      </div>
    </div>
  );
}
