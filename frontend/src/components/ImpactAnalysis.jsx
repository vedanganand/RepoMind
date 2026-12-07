import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';
import { IconCode, IconImpact } from './Icons';

export default function ImpactAnalysis({
  repo,
  selectedFile,
  onSelectFile,
  impact,
}) {
  const navigate = useNavigate();
  const { openFileInExplorer } = useRepoContext();
  const nodes = repo.graph?.nodes || [];

  const handleOpenCode = (filePath) => {
    openFileInExplorer({ repoId: repo.id, filePath, startLine: 1 });
    navigate('/explorer');
  };

  const directCount = impact?.direct_dependents?.length || 0;
  const indirectCount = impact?.indirect_dependents?.length || 0;
  const totalAffected = directCount + indirectCount;
  const depthEntries = Object.entries(impact?.all_affected_files || {});

  return (
    <div className="impact-panel">
      <div className="impact-header">
        <div className="impact-title-row">
          <IconImpact size={17} />
          <h3>Change-Impact Analysis</h3>
        </div>
        <p className="muted-text">
          Select a module to compute its downstream blast radius across the dependency graph.
        </p>
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="impact-file-select">
          Target Module
        </label>
        <select
          id="impact-file-select"
          className="repo-select"
          value={selectedFile || ''}
          onChange={(e) => onSelectFile(e.target.value)}
        >
          <option value="">-- Select a module --</option>
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.id}
            </option>
          ))}
        </select>
      </div>

      {!selectedFile ? (
        <div className="impact-empty">
          Click any node in the graph or choose a file above to inspect direct and
          transitive dependents.
        </div>
      ) : (
        <>
          <div className="impact-stats-row">
            <div className="impact-stat">
              <span className="impact-stat-val text-rose">{directCount}</span>
              <span className="impact-stat-label">Direct</span>
            </div>
            <div className="impact-stat">
              <span className="impact-stat-val text-amber">{indirectCount}</span>
              <span className="impact-stat-label">Indirect</span>
            </div>
            <div className="impact-stat">
              <span className="impact-stat-val text-cyan">{totalAffected}</span>
              <span className="impact-stat-label">Total Blast</span>
            </div>
          </div>

          <div className="impact-selected-actions">
            <span className="mono impact-selected-name">{selectedFile}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => handleOpenCode(selectedFile)}
            >
              <IconCode size={14} />
              <span>Open Code</span>
            </button>
          </div>

          {totalAffected === 0 ? (
            <div className="impact-safe-box">
              No internal modules depend on <code>{selectedFile}</code>. Safe leaf /
              entry-point module.
            </div>
          ) : (
            <div className="impact-depths">
              {depthEntries.map(([depth, files]) => (
                <div key={depth} className="impact-depth-group">
                  <div className="impact-depth-label">
                    <span
                      className={`depth-dot ${
                        depth === '1' ? 'depth-direct' : 'depth-indirect'
                      }`}
                    />
                    <span>
                      Depth {depth} ({depth === '1' ? 'Direct Dependents' : 'Transitive'})
                    </span>
                  </div>
                  <div className="impact-file-list">
                    {files.map((filePath) => (
                      <div key={filePath} className="impact-file-item">
                        <button
                          type="button"
                          className="impact-file-link"
                          onClick={() => onSelectFile(filePath)}
                          title="Inspect impact of this module"
                        >
                          {filePath}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => handleOpenCode(filePath)}
                          title="Open in Code Explorer"
                        >
                          <IconCode size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
