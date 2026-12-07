import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RepoProvider } from './context/RepoContext';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import RepositoryPage from './pages/RepositoryPage';

export default function App() {
  return (
    <RepoProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/upload" element={<RepositoryPage section="upload" />} />
          <Route path="/chat" element={<RepositoryPage section="chat" />} />
          <Route path="/explorer" element={<RepositoryPage section="explorer" />} />
          <Route path="/graph" element={<RepositoryPage section="graph" />} />
          <Route
            path="/repositories/:repoId"
            element={<RepositoryPage section="chat" />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </RepoProvider>
  );
}
