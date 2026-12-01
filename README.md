# RepoMind – AI Codebase Intelligence Engine

RepoMind is an AI-powered codebase intelligence platform designed to help developers ingest, explore, query, and analyze software repositories using semantic search, Retrieval-Augmented Generation (RAG), dependency graphing, and change-impact analysis.

## Objectives

- **Automated Repository Ingestion:** Clone GitHub repositories or upload ZIP archives, scan project files, detect languages, and extract structured code metadata and semantic chunks.
- **Codebase Q&A with RAG:** Generate vector embeddings for code chunks, index them in a vector store, and answer developer questions with grounded source citations.
- **Structural Code Intelligence:** Build dependency and function-relationship graphs to visualize module interactions and evaluate the blast radius of proposed code changes.
- **Unified Developer Experience:** Provide an interactive React dashboard for repository management, conversational code Q&A, dependency visualization, and impact inspection.

## Technology Stack

- **Backend:** Python, FastAPI, Pydantic
- **AI & Retrieval:** Code embeddings, Vector Database, Semantic Search, RAG Pipeline, LLM Integration
- **Code Intelligence:** AST Parsing, Dependency Extraction, Graph Modeling, Change-Impact Analysis
- **Frontend:** React, React Router, Axios, Vite

## Team & Module Responsibilities

| Team Member | Module | Core Responsibilities | Primary Paths |
| --- | --- | --- | --- |
| **Manthan Rohira** | Repository Processing | GitHub/ZIP ingestion, file scanning, language detection, code parsing, code chunking, metadata extraction | `backend/app/repository_processing/` |
| **Sudhanshu Pandey** | AI Engine | Code embeddings, vector database management, semantic search, RAG pipeline, LLM answer generation | `backend/app/ai_engine/` |
| **Darsh Jaiswal** | Code Intelligence | Dependency extraction, function relationship mapping, graph construction, change-impact analysis | `backend/app/code_intelligence/` |
| **Vedang Anand** | Frontend & Integration | User interface, React + Vite frontend, API integration, dashboard, deployment | `frontend/`, `backend/app/api/` |

## Project Structure

- `backend/` – FastAPI backend organized by domain modules (`repository_processing`, `ai_engine`, `code_intelligence`, `api`, `models`, `services`, `utils`) and unit tests (`tests/`).
- `frontend/` – Vite + React single-page application (`src/pages`, `src/components`, `src/services`, `src/styles`).
- `storage/` – Local storage directories for ingested repositories and generated vector indices.
- `sample_repositories/` – Sample codebases for local testing and demonstrations.
- `docs/` – Architecture notes, API documentation, and project planning documents.

## Configuration

Copy `.env.example` to `.env` and fill in your environment-specific values before running services.
