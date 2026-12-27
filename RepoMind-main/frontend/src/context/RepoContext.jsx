import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  askRepositoryQuestion,
  checkBackendHealth,
  getApiErrorMessage,
  getRepositoryIndexStatus,
  indexRepositoryChunks,
  uploadPythonRepository,
  getRepositoryFiles,
  getRepositoryGraph,
  getRepositoryImpact,
  reindexBackendRepository,
  deleteBackendRepository,
  importSourceRepository,
  importGitHubRepository,
  listBackendRepositories,
} from '../services/api';
import useBackendHealth from '../services/useBackendHealth';
import {
  analyzeRepositoryFiles,
  createDemoRepositoryFiles,
} from '../utils/repoAnalyzer';

const STORAGE_REPOS_KEY = 'repomind_repositories_v1';
const STORAGE_ACTIVE_KEY = 'repomind_active_repo_v1';
const STORAGE_CHATS_KEY = 'repomind_chat_histories_v1';

const RepoContext = createContext(null);

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function RepoProvider({ children }) {
  const [repositories, setRepositories] = useState(() =>
    loadFromStorage(STORAGE_REPOS_KEY, [])
  );
  const [activeRepoId, setActiveRepoId] = useState(() =>
    loadFromStorage(STORAGE_ACTIVE_KEY, null)
  );
  const [chatHistories, setChatHistories] = useState(() =>
    loadFromStorage(STORAGE_CHATS_KEY, {})
  );
  const [backendHealth, refreshBackendHealth] = useBackendHealth();
  const [explorerTarget, setExplorerTarget] = useState(null);
  const [syncingRepoIds, setSyncingRepoIds] = useState({});

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REPOS_KEY, JSON.stringify(repositories));
    } catch {
      // Ignore quota errors if a very large repository is loaded
    }
  }, [repositories]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_KEY, JSON.stringify(activeRepoId));
    } catch {
      // Ignore storage error
    }
  }, [activeRepoId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHATS_KEY, JSON.stringify(chatHistories));
    } catch {
      // Ignore storage error
    }
  }, [chatHistories]);

  const updateRepo = useCallback((repoId, updater) => {
    setRepositories((prev) =>
      prev.map((repo) =>
        repo.id === repoId
          ? typeof updater === 'function'
            ? updater(repo)
            : { ...repo, ...updater }
          : repo
      )
    );
  }, []);

  const refreshIndexStatus = useCallback(
    async (repoId) => {
      if (!repoId) return null;
      try {
        const status = await getRepositoryIndexStatus(repoId);
        updateRepo(repoId, {
          indexStatus: {
            state: status.indexed ? 'indexed' : 'pending',
            indexed: Boolean(status.indexed),
            chunk_count: Number(status.chunk_count || 0),
            message: status.indexed
              ? `FAISS indexed (${status.chunk_count} chunks)`
              : 'Not yet indexed in backend FAISS store',
            checkedAt: new Date().toISOString(),
          },
        });
        return status;
      } catch (err) {
        updateRepo(repoId, (repo) => ({
          ...repo,
          indexStatus: {
            ...repo.indexStatus,
            state: 'offline',
            message: getApiErrorMessage(err, 'Backend index status unavailable'),
          },
        }));
        return null;
      }
    },
    [updateRepo]
  );

  const syncRepositoryToBackend = useCallback(
    async (repo) => {
      if (!repo) return null;
      setSyncingRepoIds((prev) => ({ ...prev, [repo.id]: true }));
      updateRepo(repo.id, {
        indexStatus: {
          state: 'syncing',
          indexed: false,
          chunk_count: repo.indexStatus?.chunk_count || 0,
          message: `Embedding & indexing ${repo.chunks.length} chunks...`,
        },
      });

      try {
        const result = ['zip', 'github'].includes(repo.sourceType)
          ? await reindexBackendRepository(repo.id)
          : await indexRepositoryChunks(repo.id, repo.chunks);
        updateRepo(repo.id, {
          indexStatus: {
            state: 'indexed',
            indexed: true,
            chunk_count: result.indexed_chunks,
            message: result.message || 'Indexed in FAISS vector store',
            syncedAt: new Date().toISOString(),
          },
        });

        return result;
      } catch (err) {
        const msg = getApiErrorMessage(err, 'Failed to sync chunks to backend');
        const isNetwork = !err?.response;
        updateRepo(repo.id, {
          indexStatus: {
            state: isNetwork ? 'offline' : 'error',
            indexed: false,
            chunk_count: 0,
            message: isNetwork
              ? 'Analyzed locally (start FastAPI backend to enable FAISS + Gemini AI)'
              : msg,
          },
        });
        return null;
      } finally {
        setSyncingRepoIds((prev) => ({ ...prev, [repo.id]: false }));
      }
    },
    [updateRepo]
  );

  const addRepository = useCallback(
    async (repo, { autoSync = true } = {}) => {
      if (autoSync) {
        const uploaded = await importSourceRepository(repo.name, repo.files);
        return hydrateBackendRepository(uploaded, { name: repo.name });
      }
      setRepositories((prev) => {
        const exists = prev.some((r) => r.id === repo.id);
        if (exists) {
          return prev.map((r) => (r.id === repo.id ? repo : r));
        }
        return [repo, ...prev];
      });
      setActiveRepoId(repo.id);
      if (autoSync) {
        await syncRepositoryToBackend(repo);
      }
      return repo;
    },
    [syncRepositoryToBackend]
  );

  const hydrateBackendRepository = async (uploaded, file, activate = true) => {
    const [fileData, graphData, indexStatus] = await Promise.all([
      getRepositoryFiles(uploaded.repo_id),
      getRepositoryGraph(uploaded.repo_id),
      getRepositoryIndexStatus(uploaded.repo_id),
    ]);
    const files = (fileData.files || []).map((item) => ({
      ...item,
      symbols: (item.symbols || []).map((symbol) => ({ ...symbol,
        name: symbol.name || symbol.symbol,
        qualified_name: symbol.qualified_name || symbol.symbol,
      })),
      symbolCount: item.symbolCount ?? (item.symbols || []).length,
    }));
    const repo = {
      id: uploaded.repo_id,
      name: uploaded.repository_name || file.name.replace(/\\.zip$/i, ''),
      sourceType: 'zip',
      sourceUrl: file.name,
      files,
      totalFiles: uploaded.total_files || files.length,
      totalSymbols: uploaded.total_symbols || (fileData.symbols || []).length,
      totalChunks: uploaded.total_chunks || uploaded.indexed_chunks || 0,
      chunks: [],
      graph: graphData,
      indexStatus: {
        state: indexStatus.indexed ? 'indexed' : 'pending',
        indexed: Boolean(indexStatus.indexed),
        chunk_count: Number(indexStatus.chunk_count || uploaded.indexed_chunks || 0),
        message: uploaded.message || 'Repository indexed in backend',
      },
    };
    setRepositories((prev) => [repo, ...prev.filter((item) => item.id !== repo.id)]);
    if (activate) setActiveRepoId(repo.id);

    return repo;
  };

  const uploadRepositoryToBackend = useCallback(async (file, onProgress) => {
    const uploaded = await uploadPythonRepository(file, onProgress);
    return hydrateBackendRepository(uploaded, file);
  }, []);

  useEffect(() => {
    let cancelled = false;
    listBackendRepositories().then(async (records) => {
      if (cancelled) return;
      const ids = new Set(records.map((record) => record.repo_id));
      setRepositories((previous) => previous.filter((repo) => repo.sourceType !== 'zip' || ids.has(repo.id)));
      for (const record of records) {
        if (cancelled) break;
        try { await hydrateBackendRepository(record, {name: record.original_filename || record.repository_name}, false); }
        catch (error) {
          const unavailable = { id: record.repo_id, name: record.repository_name,
            sourceType: 'zip', files: [], chunks: [], graph: {nodes: [], edges: []},
            totalFiles: record.total_files, totalSymbols: record.total_symbols, totalChunks: record.total_chunks,
            indexStatus: {state:'error', indexed:false, message:getApiErrorMessage(error, 'Repository source unavailable')},
          };
          setRepositories((previous) => [unavailable, ...previous.filter(repo => repo.id !== record.repo_id)]);
        }
      }
    }).catch(() => { /* Health indicator reports API connection failures. */ });
    return () => { cancelled = true; };
  }, []);

  const importGitHubToBackend = async (url, branch, options) => {
    const uploaded = await importGitHubRepository(url, branch, options);
    const repo = await hydrateBackendRepository(uploaded, {name:url});
    updateRepo(repo.id, {sourceType:'github', sourceUrl:url});
    return repo;
  };

  const analyzeRepositoryImpact = useCallback(async (repoId, changedFile) => {
    return getRepositoryImpact(repoId, changedFile);
  }, []);

  const loadDemoRepository = useCallback(async () => {
    const demoFiles = createDemoRepositoryFiles();
    const analyzed = {
      name: 'auth-service-demo',
      sourceType: 'sample',
      sourceUrl: 'sample_repositories/auth-service-demo',
      files: demoFiles,
    };
    return addRepository(analyzed, { autoSync: true });
  }, [addRepository]);

  const removeRepository = useCallback(
    async (repoId) => {
      const repo = repositories.find((item) => item.id === repoId);
      try {
        if (repo && ['zip', 'github'].includes(repo.sourceType)) await deleteBackendRepository(repoId);
      } catch (err) {
        updateRepo(repoId, { indexStatus: { state: 'error', indexed: false,
          message: getApiErrorMessage(err, 'Repository deletion failed') } });
        return;
      }
      setRepositories((prev) => {
        const remaining = prev.filter((r) => r.id !== repoId);
        if (activeRepoId === repoId) {
          setActiveRepoId(remaining[0]?.id || null);
        }
        return remaining;
      });
      setChatHistories((prev) => {
        const copy = { ...prev };
        delete copy[repoId];
        return copy;
      });
    },
    [activeRepoId, repositories, updateRepo]
  );

  const sendChatQuestion = useCallback(
    async (repoId, question, topK = 6) => {
      const trimmed = question.trim();
      if (!trimmed || !repoId) return null;

      const userMsg = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      setChatHistories((prev) => ({
        ...prev,
        [repoId]: [...(prev[repoId] || []), userMsg],
      }));

      try {
        const response = await askRepositoryQuestion(repoId, trimmed, topK);
        const assistantMsg = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: response.answer,
          sources: response.sources || [],
          timestamp: new Date().toISOString(),
        };
        setChatHistories((prev) => ({
          ...prev,
          [repoId]: [...(prev[repoId] || []), assistantMsg],
        }));
        return assistantMsg;
      } catch (err) {
        const status = err?.response?.status;
        const detail = getApiErrorMessage(err, 'Failed to query backend AI engine');
        const assistantErr = {
          id: `e-${Date.now()}`,
          role: 'assistant',
          isError: true,
          content:
            status === 503
              ? `Gemini API configuration required: ${detail}. Set GEMINI_API_KEY in the project root .env file and restart FastAPI.`
              : status === 500
              ? `Backend AI generation failed (${detail}). Retry, or check the configured Gemini model and account quota.`
              : !err?.response
              ? `Cannot reach the configured backend API (${detail}). Start the backend with: uvicorn backend.app.main:app --reload`
              : `Error (${status || 'API'}): ${detail}`,
          sources: [],
          timestamp: new Date().toISOString(),
        };
        setChatHistories((prev) => ({
          ...prev,
          [repoId]: [...(prev[repoId] || []), assistantErr],
        }));
        return assistantErr;
      }
    },
    []
  );

  const clearChatHistory = useCallback((repoId) => {
    setChatHistories((prev) => ({ ...prev, [repoId]: [] }));
  }, []);

  const openFileInExplorer = useCallback(
    ({ repoId, filePath, startLine = 1, endLine = null }) => {
      if (repoId) setActiveRepoId(repoId);
      setExplorerTarget({
        repoId: repoId || activeRepoId,
        filePath,
        startLine,
        endLine: endLine || startLine,
        nonce: Date.now(),
      });
    },
    [activeRepoId]
  );

  const activeRepo = useMemo(() => {
    if (!repositories.length) return null;
    return repositories.find((r) => r.id === activeRepoId) || repositories[0];
  }, [repositories, activeRepoId]);

  const value = {
    repositories,
    activeRepo,
    activeRepoId: activeRepo?.id || null,
    setActiveRepoId,
    backendHealth,
    refreshBackendHealth,
    refreshIndexStatus,
    syncRepositoryToBackend,
    syncingRepoIds,
    addRepository,
    uploadRepositoryToBackend,
    importGitHubToBackend,
    analyzeRepositoryImpact,
    loadDemoRepository,
    removeRepository,
    chatHistories,
    sendChatQuestion,
    clearChatHistory,
    explorerTarget,
    openFileInExplorer,
  };

  return <RepoContext.Provider value={value}>{children}</RepoContext.Provider>;
}

export function useRepoContext() {
  const ctx = useContext(RepoContext);
  if (!ctx) {
    throw new Error('useRepoContext must be used inside RepoProvider');
  }
  return ctx;
}
