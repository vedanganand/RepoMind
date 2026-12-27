import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import { IconCode, IconFile, IconFolder, IconGraph, IconSearch } from './Icons';

function buildFileTree(files) {
  const root = { name: '', path: '', type: 'dir', children: {} };
  for (const file of files) {
    const parts = file.file_path.split('/');
    let node = root;
    parts.forEach((part, idx) => {
      const isFile = idx === parts.length - 1;
      if (!node.children[part]) {
        node.children[part] = {
          name: part,
          path: parts.slice(0, idx + 1).join('/'),
          type: isFile ? 'file' : 'dir',
          file: isFile ? file : null,
          children: {},
        };
      }
      node = node.children[part];
    });
  }
  return root;
}

function sortTreeChildren(childrenMap) {
  return Object.values(childrenMap).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function TreeNode({
  node,
  depth,
  selectedPath,
  expandedDirs,
  onToggleDir,
  onSelectFile,
}) {
  if (node.type === 'file') {
    const isActive = node.path === selectedPath;
    return (
      <button
        type="button"
        className={`tree-file-btn ${isActive ? 'active' : ''}`}
        style={{ paddingLeft: `${12 + depth * 14}px` }}
        onClick={() => onSelectFile(node.file)}
      >
        <IconFile size={14} />
        <span className="tree-node-name">{node.name}</span>
        {node.file.symbolCount > 0 && (
          <span className="tree-symbol-count">{node.file.symbolCount}</span>
        )}
      </button>
    );
  }

  const isExpanded = expandedDirs[node.path] !== false;
  const children = sortTreeChildren(node.children);

  return (
    <div className="tree-dir-group">
      <button
        type="button"
        className="tree-dir-btn"
        style={{ paddingLeft: `${10 + depth * 14}px` }}
        onClick={() => onToggleDir(node.path)}
      >
        <span className={`tree-caret ${isExpanded ? 'open' : ''}`}>▸</span>
        <IconFolder size={14} />
        <span className="tree-node-name">{node.name}</span>
      </button>
      {isExpanded && (
        <div>
          {children.map((child) => (
            <TreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              expandedDirs={expandedDirs}
              onToggleDir={onToggleDir}
              onSelectFile={onSelectFile}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function CodeExplorer({ repo }) {
  const navigate = useNavigate();
  const { explorerTarget } = useRepoContext();

  const [fileFilter, setFileFilter] = useState('');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [selectedPath, setSelectedPath] = useState(repo.files[0]?.file_path || '');
  const [highlightRange, setHighlightRange] = useState(null);
  const [expandedDirs, setExpandedDirs] = useState({});
  const codeContainerRef = useRef(null);

  useEffect(() => {
    if (
      explorerTarget &&
      explorerTarget.repoId === repo.id &&
      explorerTarget.filePath
    ) {
      const exists = repo.files.some((f) => f.file_path === explorerTarget.filePath);
      if (exists) {
        setSelectedPath(explorerTarget.filePath);
        setHighlightRange({
          start: explorerTarget.startLine || 1,
          end: explorerTarget.endLine || explorerTarget.startLine || 1,
        });
      }
    }
  }, [explorerTarget, repo.id, repo.files]);

  useEffect(() => {
    if (!repo.files.some((f) => f.file_path === selectedPath)) {
      setSelectedPath(repo.files[0]?.file_path || '');
      setHighlightRange(null);
    }
  }, [repo.files, selectedPath]);

  useEffect(() => {
    if (!highlightRange || !codeContainerRef.current) return;
    const targetRow = codeContainerRef.current.querySelector(
      `[data-line="${highlightRange.start}"]`
    );
    if (targetRow) {
      targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightRange, selectedPath]);

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return repo.files;
    return repo.files.filter(
      (f) =>
        f.file_path.toLowerCase().includes(q) ||
        f.symbols?.some((s) => s.name.toLowerCase().includes(q))
    );
  }, [repo.files, fileFilter]);

  const fileTree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  const activeFile = useMemo(
    () => repo.files.find((f) => f.file_path === selectedPath) || repo.files[0],
    [repo.files, selectedPath]
  );

  const visibleSymbols = useMemo(() => {
    if (!activeFile) return [];
    const q = symbolFilter.trim().toLowerCase();
    const list = activeFile.symbols || [];
    if (!q) return list;
    return list.filter((s) => s.name.toLowerCase().includes(q));
  }, [activeFile, symbolFilter]);

  const handleToggleDir = (path) => {
    setExpandedDirs((prev) => ({
      ...prev,
      [path]: prev[path] === false,
    }));
  };

  const handleSelectFile = (file) => {
    setSelectedPath(file.file_path);
    setHighlightRange(null);
  };

  const handleJumpToSymbol = (sym) => {
    setHighlightRange({ start: sym.start_line, end: sym.end_line });
  };

  const codeLines = useMemo(() => {
    if (!activeFile?.content) return [];
    return activeFile.content.split(/\r?\n/);
  }, [activeFile]);

  return (
    <div className="explorer-layout">
      {/* Pane 1: File Tree */}
      <div className="explorer-pane explorer-tree-pane">
        <div className="pane-header">
          <span>Files ({filteredFiles.length})</span>
        </div>
        <div className="pane-search">
          <IconSearch size={14} />
          <input
            type="text"
            placeholder="Filter files or symbols..."
            aria-label="Filter files or symbols"
            value={fileFilter}
            onChange={(e) => setFileFilter(e.target.value)}
          />
        </div>
        <div className="tree-scroll">
          {filteredFiles.length === 0 ? (
            <div className="pane-empty">No matching files</div>
          ) : (
            sortTreeChildren(fileTree.children).map((node) => (
              <TreeNode
                key={node.path}
                node={node}
                depth={0}
                selectedPath={activeFile?.file_path}
                expandedDirs={expandedDirs}
                onToggleDir={handleToggleDir}
                onSelectFile={handleSelectFile}
              />
            ))
          )}
        </div>
      </div>

      {/* Pane 2: Code Viewer */}
      <div className="explorer-pane explorer-code-pane">
        {activeFile ? (
          <>
            <div className="code-viewer-header">
              <div className="code-file-title">
                <IconCode size={15} />
                <span className="mono">{activeFile.file_path}</span>
                <span className="lang-pill">{activeFile.language}</span>
                <span className="meta-muted">{activeFile.line_count} lines</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('/graph')}
                title="View module relationships in Dependency Graph"
              >
                <IconGraph size={14} />
                <span>View Graph</span>
              </button>
            </div>
            <div className="code-scroll" ref={codeContainerRef}>
              <table className="code-table">
                <tbody>
                  {codeLines.map((lineText, idx) => {
                    const lineNumber = idx + 1;
                    const isHighlighted =
                      highlightRange &&
                      lineNumber >= highlightRange.start &&
                      lineNumber <= highlightRange.end;
                    return (
                      <tr
                        key={lineNumber}
                        data-line={lineNumber}
                        className={isHighlighted ? 'code-line-highlighted' : ''}
                      >
                        <td className="code-line-num">{lineNumber}</td>
                        <td className="code-line-content">
                          <pre>{lineText || ' '}</pre>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="pane-empty">Select a file to inspect source code</div>
        )}
      </div>

      {/* Pane 3: Functions & Symbol Outline */}
      <div className="explorer-pane explorer-outline-pane">
        <div className="pane-header">
          <span>Functions &amp; Symbols ({visibleSymbols.length})</span>
        </div>
        <div className="pane-search">
          <IconSearch size={14} />
          <input
            type="text"
            placeholder="Filter functions..."
            aria-label="Filter functions"
            value={symbolFilter}
            onChange={(e) => setSymbolFilter(e.target.value)}
          />
        </div>
        <div className="outline-scroll">
          {visibleSymbols.length === 0 ? (
            <div className="pane-empty">
              No extracted functions or classes in this file.
            </div>
          ) : (
            visibleSymbols.map((sym, idx) => (
              <button
                key={`${sym.qualified_name}-${sym.start_line}-${idx}`}
                type="button"
                className="outline-item"
                onClick={() => handleJumpToSymbol(sym)}
              >
                <div className="outline-item-top">
                  <span className={`symbol-kind kind-${sym.symbol_type}`}>
                    {sym.symbol_type === 'class'
                      ? 'C'
                      : sym.symbol_type === 'method'
                      ? 'M'
                      : 'ƒ'}
                  </span>
                  <span className="outline-name">{sym.name}</span>
                  {sym.is_async && <span className="async-tag">async</span>}
                </div>
                <div className="outline-item-meta">
                  <span>
                    {sym.arguments?.length
                      ? `(${sym.arguments.join(', ')})`
                      : sym.symbol_type === 'class'
                      ? 'class definition'
                      : '()'}
                  </span>
                  <span>
                    L{sym.start_line}–{sym.end_line}
                  </span>
                </div>
              </button>
            ))
          )}

          {activeFile?.imports?.length > 0 && (
            <div className="outline-imports-section">
              <div className="outline-subhead">
                Imports ({activeFile.imports.length})
              </div>
              {activeFile.imports.map((imp, idx) => (
                <div key={`${imp.module}-${imp.line}-${idx}`} className="import-row">
                  <span className="mono">{imp.module || '(relative)'}</span>
                  <span className="meta-muted">L{imp.line}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
