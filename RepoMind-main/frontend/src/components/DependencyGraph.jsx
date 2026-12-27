import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRepoContext } from '../context/RepoContext';

import { IconCode, IconSearch } from './Icons';
import { getRepositoryImpact } from '../services/api';
import ImpactAnalysis from './ImpactAnalysis';

function computeLayeredLayout(nodes, edges) {
  if (!nodes.length) return new Map();

  // Compute topological depth (modules that import others on left, leaf dependencies on right)
  const outMap = new Map();
  const inDegree = new Map();
  nodes.forEach((n) => {
    outMap.set(n.id, []);
    inDegree.set(n.id, 0);
  });

  edges.forEach((e) => {
    if (outMap.has(e.source) && inDegree.has(e.target)) {
      outMap.get(e.source).push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
    }
  });

  const depth = new Map();
  const queue = [];
  nodes.forEach((n) => {
    if ((inDegree.get(n.id) || 0) === 0) {
      depth.set(n.id, 0);
      queue.push(n.id);
    }
  });

  while (queue.length > 0) {
    const curr = queue.shift();
    const nextD = (depth.get(curr) || 0) + 1;
    for (const target of outMap.get(curr) || []) {
      const boundedDepth = Math.min(nextD, 6);
      if (!depth.has(target) || depth.get(target) < boundedDepth) {
        depth.set(target, boundedDepth);
        queue.push(target);
      }
    }
  }

  nodes.forEach((n) => {
    if (!depth.has(n.id)) depth.set(n.id, 0);
  });

  const layers = new Map();
  nodes.forEach((n) => {
    const d = depth.get(n.id) || 0;
    if (!layers.has(d)) layers.set(d, []);
    layers.get(d).push(n);
  });

  const sortedLayers = Array.from(layers.keys()).sort((a, b) => a - b);
  const colSpacing = 240;
  const rowSpacing = 96;
  const positions = new Map();

  const maxRows = Math.max(...sortedLayers.map((d) => layers.get(d).length), 1);
  const canvasHeight = Math.max(460, maxRows * rowSpacing + 100);

  sortedLayers.forEach((layerKey, colIdx) => {
    const colNodes = layers.get(layerKey);
    const totalColHeight = (colNodes.length - 1) * rowSpacing;
    const startY = canvasHeight / 2 - totalColHeight / 2;
    colNodes.forEach((node, rowIdx) => {
      positions.set(node.id, {
        x: 140 + colIdx * colSpacing,
        y: startY + rowIdx * rowSpacing,
      });
    });
  });

  return positions;
}

export default function DependencyGraph({ repo }) {
  const navigate = useNavigate();
  const { openFileInExplorer } = useRepoContext();

  const nodes = repo.graph?.nodes || [];
  const edges = repo.graph?.edges || [];

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFile, setSelectedFile] = useState(
    edges[0]?.target || nodes[0]?.id || ''
  );
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(null);

  const visibleNodes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter((n) => n.id.toLowerCase().includes(q));
  }, [nodes, searchTerm]);

  const visibleNodeSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e) => visibleNodeSet.has(e.source) && visibleNodeSet.has(e.target)
      ),
    [edges, visibleNodeSet]
  );

  const positions = useMemo(
    () => computeLayeredLayout(visibleNodes, visibleEdges),
    [visibleNodes, visibleEdges]
  );

  const [impact, setImpact] = useState({
    changed_file: selectedFile,
    direct_dependents: [],
    indirect_dependents: [],
    all_affected_files: {},
  });
  const [impactError, setImpactError] = useState('');

  useEffect(() => {
    let active = true;
    if (!selectedFile) return undefined;
    setImpactError('');
    getRepositoryImpact(repo.id, selectedFile)
      .then((result) => { if (active) setImpact(result); })
      .catch(() => {
        if (active) {
          setImpactError('Impact analysis unavailable. Retry after checking the backend.');
          setImpact({
            changed_file: selectedFile,
            direct_dependents: [],
            indirect_dependents: [],
            all_affected_files: {},
          });
        }
      });
    return () => { active = false; };
  }, [repo.id, selectedFile]);

  const directSet = useMemo(
    () => new Set(impact.direct_dependents || []),
    [impact]
  );
  const indirectSet = useMemo(
    () => new Set(impact.indirect_dependents || []),
    [impact]
  );

  const outgoingTargets = useMemo(
    () =>
      new Set(
        edges.filter((e) => e.source === selectedFile).map((e) => e.target)
      ),
    [edges, selectedFile]
  );

  const bounds = useMemo(() => {
    let maxX = 820;
    let maxY = 500;
    positions.forEach((pos) => {
      if (pos.x + 180 > maxX) maxX = pos.x + 180;
      if (pos.y + 100 > maxY) maxY = pos.y + 100;
    });
    return { width: maxX, height: maxY };
  }, [positions]);

  const handleMouseDown = (e) => {
    if (e.target.closest('.graph-node-group')) return;
    setDragging({
      startX: e.clientX - pan.x,
      startY: e.clientY - pan.y,
    });
  };

  const handleMouseMove = (e) => {
    if (!dragging) return;
    setPan({
      x: e.clientX - dragging.startX,
      y: e.clientY - dragging.startY,
    });
  };

  const handleMouseUp = () => setDragging(null);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="graph-workspace">
      <div className="graph-main-panel">
        <div className="graph-toolbar">
          <div className="pane-search graph-search">
            <IconSearch size={14} />
            <input
              type="text"
              placeholder="Filter modules..."
              aria-label="Filter modules"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="graph-legend">
            <span className="legend-item">
              <i className="legend-dot dot-selected" /> Selected
            </span>
            <span className="legend-item">
              <i className="legend-dot dot-direct" /> Direct Dependent
            </span>
            <span className="legend-item">
              <i className="legend-dot dot-indirect" /> Indirect Dependent
            </span>
            <span className="legend-item">
              <i className="legend-dot dot-import" /> Imports
            </span>
          </div>

          <div className="graph-zoom-controls">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
            >
              −
            </button>
            <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
            >
              +
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetView}>
              Reset
            </button>
          </div>
        </div>

        <div
          className="graph-canvas-wrap"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {visibleNodes.length === 0 ? (
            <div className="pane-empty">No modules match your filter.</div>
          ) : (
            <svg
              className="graph-svg"
              viewBox={`0 0 ${bounds.width} ${bounds.height}`}
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                <marker
                  id="arrow-default"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                </marker>
                <marker
                  id="arrow-active"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#22d3ee" />
                </marker>
                <marker
                  id="arrow-impact"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
                </marker>
              </defs>

              <g
                transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
              >
                {visibleEdges.map((edge, idx) => {
                  const p1 = positions.get(edge.source);
                  const p2 = positions.get(edge.target);
                  if (!p1 || !p2) return null;

                  const isOutgoing = edge.source === selectedFile;
                  const isIncomingImpact =
                    edge.target === selectedFile ||
                    (directSet.has(edge.source) &&
                      (edge.target === selectedFile ||
                        directSet.has(edge.target) ||
                        indirectSet.has(edge.target)));

                  const x1 = p1.x + 84;
                  const y1 = p1.y;
                  const x2 = p2.x - 90;
                  const y2 = p2.y;
                  const midX = (x1 + x2) / 2;

                  const stroke = isIncomingImpact
                    ? '#f43f5e'
                    : isOutgoing
                    ? '#22d3ee'
                    : '#334155';
                  const marker = isIncomingImpact
                    ? 'url(#arrow-impact)'
                    : isOutgoing
                    ? 'url(#arrow-active)'
                    : 'url(#arrow-default)';

                  return (
                    <g key={`${edge.source}-${edge.target}-${idx}`}>
                      <path
                        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isOutgoing || isIncomingImpact ? 2.2 : 1.4}
                        strokeOpacity={
                          !selectedFile || isOutgoing || isIncomingImpact ? 0.95 : 0.45
                        }
                        markerEnd={marker}
                      />
                    </g>
                  );
                })}

                {visibleNodes.map((node) => {
                  const pos = positions.get(node.id);
                  if (!pos) return null;

                  const isSelected = node.id === selectedFile;
                  const isDirect = directSet.has(node.id);
                  const isIndirect = indirectSet.has(node.id);
                  const isImportedBySelected = outgoingTargets.has(node.id);

                  let stateClass = 'node-default';
                  if (isSelected) stateClass = 'node-selected';
                  else if (isDirect) stateClass = 'node-direct';
                  else if (isIndirect) stateClass = 'node-indirect';
                  else if (isImportedBySelected) stateClass = 'node-imported';

                  const shortLabel =
                    node.label.length > 22
                      ? `…${node.label.slice(-21)}`
                      : node.label;

                  return (
                    <g
                      key={node.id}
                      className={`graph-node-group ${stateClass}`}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedFile(node.id);
                        }
                      }}
                      transform={`translate(${pos.x - 84}, ${pos.y - 24})`}
                      onClick={() => setSelectedFile(node.id)}
                      onDoubleClick={() => {
                        openFileInExplorer({
                          repoId: repo.id,
                          filePath: node.id,
                          startLine: 1,
                        });
                        navigate('/explorer');
                      }}
                    >
                      <rect width="168" height="48" rx="10" />
                      <text x="12" y="21" className="node-title">
                        {shortLabel}
                      </text>
                      <text x="12" y="37" className="node-subtitle">
                        {node.language || 'Python'}
                        {Number.isInteger(node.symbolCount) ? ` • ${node.symbolCount} symbols` : ''}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>

        <div className="graph-footer-bar">
          <span>
            Showing <strong>{visibleNodes.length}</strong> modules &amp;{' '}
            <strong>{visibleEdges.length}</strong> internal import edges. Tip: click a
            node to analyze blast radius, or double-click to inspect its source code.
          </span>
          {selectedFile && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                openFileInExplorer({
                  repoId: repo.id,
                  filePath: selectedFile,
                  startLine: 1,
                });
                navigate('/explorer');
              }}
            >
              <IconCode size={14} />
              <span>Open {selectedFile}</span>
            </button>
          )}
        </div>
      </div>

      {impactError ? <div role="alert">{impactError}</div> : <ImpactAnalysis
        repo={repo}
        selectedFile={selectedFile}
        onSelectFile={setSelectedFile}
        impact={impact}
      />}
    </div>
  );
}
