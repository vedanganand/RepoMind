// @vitest-environment jsdom
import React from 'react';
import { test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SourceCitation from './SourceCitation';

const open = vi.hoisted(() => vi.fn());
vi.mock('../context/RepoContext', () => ({useRepoContext: () => ({openFileInExplorer: open})}));
afterEach(() => {cleanup(); vi.clearAllMocks();});

test('source citation opens exact repository file and line range', () => {
  render(<MemoryRouter><SourceCitation repoId="sample" sources={[{source_id:'S1', file_path:'main.py', start_line:3, end_line:7, symbol:'main'}]}/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button'));
  expect(open).toHaveBeenCalledWith({repoId:'sample', filePath:'main.py', startLine:3, endLine:7});
});

test('empty sources do not display fabricated citation cards', () => {
  render(<MemoryRouter><SourceCitation sources={[]}/></MemoryRouter>);
  expect(screen.queryByRole('button')).toBeNull();
});
