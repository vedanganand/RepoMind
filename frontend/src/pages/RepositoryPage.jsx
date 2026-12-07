import React, { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import ChatBox from '../components/ChatBox';
import CodeExplorer from '../components/CodeExplorer';
import DependencyGraph from '../components/DependencyGraph';
import { IconUpload } from '../components/Icons';
import RepositoryUpload from '../components/RepositoryUpload';
import WorkspaceLayout, { EmptyRepoPrompt } from '../components/WorkspaceLayout';
import { useRepoContext } from '../context/RepoContext';

const SECTION_META = {
  upload: {
    title: 'Repository Upload',
    subtitle:
      'Ingest a codebase from a ZIP archive, public GitHub repository, or local folder.',
  },
  chat: {
    title: 'AI Codebase Chat',
    subtitle:
      'Ask questions about architecture, auth flows, APIs, and bugs with grounded [S1] source citations.',
  },
  explorer: {
    title: 'Code Explorer',
    subtitle:
      'Browse repository files, inspect source lines, and jump to extracted functions and classes.',
  },
  graph: {
    title: 'Dependency Graph & Impact Analysis',
    subtitle:
      'Visualize module import relationships and calculate the downstream blast radius of changes.',
  },
};

export default function RepositoryPage({ section = 'chat' }) {
  const { repoId } = useParams();
  const { activeRepo, setActiveRepoId } = useRepoContext();

  useEffect(() => {
    if (repoId) {
      setActiveRepoId(repoId);
    }
  }, [repoId, setActiveRepoId]);

  const meta = SECTION_META[section] || SECTION_META.chat;

  if (section === 'upload') {
    return (
      <WorkspaceLayout title={meta.title} subtitle={meta.subtitle}>
        <RepositoryUpload />
      </WorkspaceLayout>
    );
  }

  return (
    <WorkspaceLayout
      title={meta.title}
      subtitle={
        activeRepo
          ? `${activeRepo.name} — ${meta.subtitle}`
          : meta.subtitle
      }
      actions={
        <Link to="/upload" className="btn btn-secondary btn-sm">
          <IconUpload size={15} />
          <span>Upload Repo</span>
        </Link>
      }
    >
      {!activeRepo ? (
        <EmptyRepoPrompt
          title={`Load a repository to use ${meta.title}`}
          description="Upload a ZIP file, connect a GitHub repository, or load the sample authentication codebase."
        />
      ) : section === 'chat' ? (
        <ChatBox repo={activeRepo} />
      ) : section === 'explorer' ? (
        <CodeExplorer repo={activeRepo} />
      ) : (
        <DependencyGraph repo={activeRepo} />
      )}
    </WorkspaceLayout>
  );
}
