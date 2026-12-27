/**
 * Client-side repository scanning, symbol extraction, chunking,
 * dependency graph building, and BFS blast-radius impact analysis.
 * Mirrors the contracts of backend/app/repository_processing & code_intelligence.
 */

export const IGNORED_DIRECTORIES = new Set([
  '.git',
  '__pycache__',
  'node_modules',
  '.venv',
  'venv',
  'dist',
  'build',
  '.next',
  '.idea',
  '.vscode',
  'coverage',
]);

export const EXTENSION_TO_LANGUAGE = {
  '.py': 'python',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.java': 'java',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.c': 'c',
  '.h': 'c',
  '.go': 'go',
  '.rs': 'rust',
  '.rb': 'ruby',
  '.php': 'php',
  '.sql': 'sql',
  '.json': 'json',
  '.md': 'markdown',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.css': 'css',
  '.html': 'html',
};

export function shouldIncludeFilePath(filePath) {
  const clean = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = clean.split('/');
  if (parts.some((part) => IGNORED_DIRECTORIES.has(part))) {
    return false;
  }
  const fileName = parts[parts.length - 1] || '';
  if (!fileName || fileName.startsWith('.DS_Store')) return false;
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = fileName.slice(dotIdx).toLowerCase();
  return Boolean(EXTENSION_TO_LANGUAGE[ext]);
}

export function detectLanguage(filePath) {
  const lower = filePath.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return 'unknown';
  return EXTENSION_TO_LANGUAGE[lower.slice(dotIdx)] || 'unknown';
}

export function slugifyRepoId(name) {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `repo-${Date.now()}`;
}

/**
 * Extract functions, classes, and imports from source code.
 */
export function extractSymbolsFromFile(filePath, code, language) {
  const lines = code.split(/\r?\n/);
  const symbols = [];
  const imports = [];

  if (language === 'python') {
    const scopeStack = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const indent = line.search(/\S/);
      while (
        scopeStack.length > 0 &&
        scopeStack[scopeStack.length - 1].indent >= indent
      ) {
        scopeStack.pop();
      }

      const classMatch = line.match(/^\s*class\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:/);
      if (classMatch) {
        const name = classMatch[1];
        const endLine = findPythonBlockEnd(lines, i, indent);
        const sym = {
          name,
          qualified_name: [...scopeStack.map((s) => s.name), name].join('.'),
          symbol_type: 'class',
          arguments: [],
          parents: classMatch[2]
            ? classMatch[2]
                .split(',')
                .map((p) => p.trim())
                .filter(Boolean)
            : [],
          start_line: lineNo,
          end_line: endLine,
          is_async: false,
          file_path: filePath,
          language,
        };
        symbols.push(sym);
        scopeStack.push({ name, indent, type: 'class' });
        continue;
      }

      const fnMatch = line.match(
        /^\s*(async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/
      );
      if (fnMatch) {
        const isAsync = Boolean(fnMatch[1]);
        const name = fnMatch[2];
        const args = fnMatch[3]
          .split(',')
          .map((a) => a.trim().split(':')[0].split('=')[0].trim())
          .filter((a) => a && a !== 'self' && a !== 'cls');
        const endLine = findPythonBlockEnd(lines, i, indent);
        const parentScope = scopeStack[scopeStack.length - 1];
        const symbolType =
          parentScope && parentScope.type === 'class' ? 'method' : 'function';
        symbols.push({
          name,
          qualified_name: [...scopeStack.map((s) => s.name), name].join('.'),
          symbol_type: symbolType,
          arguments: args,
          start_line: lineNo,
          end_line: endLine,
          is_async: isAsync,
          scope: scopeStack.map((s) => s.name).join('.') || null,
          file_path: filePath,
          language,
        });
        scopeStack.push({ name, indent, type: 'function' });
        continue;
      }

      const importMatch = line.match(/^\s*import\s+([A-Za-z0-9_.,\s]+)/);
      if (importMatch) {
        const mods = importMatch[1]
          .split(',')
          .map((m) => m.trim().split(/\s+as\s+/)[0].trim())
          .filter(Boolean);
        mods.forEach((mod) => {
          imports.push({ module: mod, level: 0, line: lineNo, type: 'import' });
        });
        continue;
      }

      const fromImportMatch = line.match(
        /^\s*from\s+(\.*)([A-Za-z0-9_.]*)\s+import\s+(.+)/
      );
      if (fromImportMatch) {
        imports.push({
          module: fromImportMatch[2] || '',
          level: fromImportMatch[1].length,
          line: lineNo,
          type: 'from_import',
          raw: trimmed,
        });
      }
    }
  } else if (language === 'javascript' || language === 'typescript') {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;

      const classMatch = line.match(
        /^\s*(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_$][\w$]*)/
      );
      if (classMatch) {
        symbols.push({
          name: classMatch[1],
          qualified_name: classMatch[1],
          symbol_type: 'class',
          arguments: [],
          start_line: lineNo,
          end_line: findBraceBlockEnd(lines, i),
          is_async: false,
          file_path: filePath,
          language,
        });
        continue;
      }

      const fnMatch = line.match(
        /^\s*(?:export\s+(?:default\s+)?)?(async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/
      );
      if (fnMatch) {
        symbols.push({
          name: fnMatch[2],
          qualified_name: fnMatch[2],
          symbol_type: 'function',
          arguments: parseSimpleArgs(fnMatch[3]),
          start_line: lineNo,
          end_line: findBraceBlockEnd(lines, i),
          is_async: Boolean(fnMatch[1]),
          file_path: filePath,
          language,
        });
        continue;
      }

      const arrowMatch = line.match(
        /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?\(([^)]*)\)\s*=>/
      );
      if (arrowMatch) {
        symbols.push({
          name: arrowMatch[1],
          qualified_name: arrowMatch[1],
          symbol_type: 'function',
          arguments: parseSimpleArgs(arrowMatch[3]),
          start_line: lineNo,
          end_line: findBraceBlockEnd(lines, i),
          is_async: Boolean(arrowMatch[2]),
          file_path: filePath,
          language,
        });
        continue;
      }

      const esmImport = line.match(
        /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/
      );
      if (esmImport) {
        imports.push({
          module: esmImport[1],
          line: lineNo,
          type: 'import',
        });
        continue;
      }

      const reqMatch = line.match(/require\(['"]([^'"]+)['"]\)/);
      if (reqMatch) {
        imports.push({
          module: reqMatch[1],
          line: lineNo,
          type: 'require',
        });
      }
    }
  } else if (['java', 'go', 'cpp', 'c', 'rust'].includes(language)) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineNo = i + 1;
      const fnMatch =
        language === 'go'
          ? line.match(/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(([^)]*)\)/)
          : language === 'rust'
          ? line.match(/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/)
          : line.match(
              /^\s*(?:public|private|protected|static|\s)*[\w<>[\]]+\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/
            );
      if (fnMatch) {
        symbols.push({
          name: fnMatch[1],
          qualified_name: fnMatch[1],
          symbol_type: 'function',
          arguments: parseSimpleArgs(fnMatch[2]),
          start_line: lineNo,
          end_line: findBraceBlockEnd(lines, i),
          is_async: line.includes('async '),
          file_path: filePath,
          language,
        });
      }
    }
  }

  return { symbols, imports };
}

function parseSimpleArgs(raw) {
  if (!raw) return [];
  return raw
    .split(',')
    .map((a) => a.trim().split(/[:=]/)[0].trim())
    .filter(Boolean);
}

function findPythonBlockEnd(lines, startIdx, baseIndent) {
  let endIdx = startIdx;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const indent = lines[i].search(/\S/);
    if (indent <= baseIndent) {
      break;
    }
    endIdx = i;
  }
  return endIdx + 1;
}

function findBraceBlockEnd(lines, startIdx) {
  let depth = 0;
  let seenOpen = false;
  for (let i = startIdx; i < lines.length; i += 1) {
    for (const ch of lines[i]) {
      if (ch === '{') {
        depth += 1;
        seenOpen = true;
      } else if (ch === '}') {
        depth -= 1;
        if (seenOpen && depth <= 0) {
          return i + 1;
        }
      }
    }
  }
  return Math.min(lines.length, startIdx + 15);
}

/**
 * Chunk code matching backend/app/repository_processing/chunker.py
 * plus symbol-aware chunks for better semantic retrieval.
 */
export function chunkCode(
  code,
  filePath,
  language,
  symbols = [],
  chunkSize = 80,
  overlap = 10
) {
  const lines = code.split(/\r?\n/);
  const chunks = [];

  // Add function/class symbol chunks for sharp semantic retrieval
  for (const sym of symbols) {
    if (sym.symbol_type === 'function' || sym.symbol_type === 'class' || sym.symbol_type === 'method') {
      const snippet = lines.slice(sym.start_line - 1, sym.end_line).join('\n');
      if (snippet.trim()) {
        chunks.push({
          file_path: filePath,
          language,
          symbol: sym.qualified_name || sym.name,
          symbol_type: sym.symbol_type,
          code: snippet,
          start_line: sym.start_line,
          end_line: sym.end_line,
        });
      }
    }
  }

  // Also include line-window chunks if file has non-symbol lines or non-Python code
  if (chunks.length === 0 || lines.length > 0) {
    let start = 0;
    let windowIndex = 1;
    while (start < lines.length) {
      const end = Math.min(start + chunkSize, lines.length);
      const chunkText = lines.slice(start, end).join('\n');
      if (chunkText.trim()) {
        chunks.push({
          file_path: filePath,
          language,
          symbol: `chunk_${windowIndex}`,
          symbol_type: 'code_chunk',
          code: chunkText,
          start_line: start + 1,
          end_line: end,
        });
        windowIndex += 1;
      }
      if (end === lines.length) break;
      start = end - overlap;
    }
  }

  return chunks;
}

/**
 * Build dependency graph (`{ nodes, edges }`) matching graph_builder.py.
 */
export function buildDependencyGraph(files, fileImportsMap) {
  const filePathSet = new Set(files.map((f) => f.file_path));
  const pythonModuleMap = new Map();

  for (const file of files) {
    if (file.language === 'python') {
      let mod = file.file_path.replace(/\.py$/, '').replace(/\//g, '.');
      if (mod.endsWith('.__init__')) {
        mod = mod.slice(0, -9);
      }
      pythonModuleMap.set(mod, file.file_path);
    }
  }

  const edgeMap = new Map();

  for (const file of files) {
    const sourcePath = file.file_path;
    const imports = fileImportsMap.get(sourcePath) || [];

    for (const item of imports) {
      let targetPath = null;

      if (file.language === 'python') {
        const candidates = [];
        if (item.type === 'import') {
          candidates.push(item.module);
        } else {
          const parts = sourcePath.replace(/\.py$/, '').split('/').slice(0, -1);
          if ((item.level || 0) > 0) {
            const removeCount = item.level - 1;
            if (removeCount <= parts.length) {
              const baseParts = parts.slice(0, parts.length - removeCount);
              if (item.module) baseParts.push(...item.module.split('.'));
              if (baseParts.length > 0) candidates.push(baseParts.join('.'));
            }
          } else if (item.module) {
            candidates.push(item.module);
          }
        }
        for (const candidate of candidates) {
          const resolved = pythonModuleMap.get(candidate);
          if (resolved && resolved !== sourcePath) {
            targetPath = resolved;
            break;
          }
        }
      } else if (file.language === 'javascript' || file.language === 'typescript') {
        if (item.module && item.module.startsWith('.')) {
          targetPath = resolveRelativeJsImport(sourcePath, item.module, filePathSet);
        }
      }

      if (targetPath && targetPath !== sourcePath) {
        const key = `${sourcePath}::${targetPath}::${item.line}`;
        if (!edgeMap.has(key)) {
          edgeMap.set(key, {
            source: sourcePath,
            target: targetPath,
            relationship: 'imports',
            line: item.line,
          });
        }
      }
    }
  }

  const nodes = files
    .filter((f) => f.language !== 'markdown' && f.language !== 'json')
    .map((f) => ({
      id: f.file_path,
      label: f.file_path,
      type: 'file',
      language: f.language,
      symbolCount: f.symbolCount || 0,
    }));

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = Array.from(edgeMap.values()).filter(
    (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
  );

  return { nodes, edges };
}

function resolveRelativeJsImport(sourcePath, specifier, filePathSet) {
  const dirParts = sourcePath.split('/').slice(0, -1);
  for (const segment of specifier.split('/')) {
    if (segment === '.' || segment === '') continue;
    if (segment === '..') {
      dirParts.pop();
    } else {
      dirParts.push(segment);
    }
  }
  const base = dirParts.join('/');
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  return candidates.find((c) => filePathSet.has(c)) || null;
}

/**
 * BFS change-impact analysis matching backend/app/code_intelligence/impact_analyzer.py.
 */
export function analyzeImpact(graph, changedFile) {
  if (!changedFile || !graph?.nodes?.some((n) => n.id === changedFile)) {
    return {
      changed_file: changedFile || '',
      direct_dependents: [],
      indirect_dependents: [],
      all_affected_files: {},
    };
  }

  // Incoming edges: if A imports B (A -> B), changing B affects A.
  const incoming = new Map();
  for (const edge of graph.edges) {
    if (!incoming.has(edge.target)) incoming.set(edge.target, []);
    incoming.get(edge.target).push(edge.source);
  }

  const depths = new Map([[changedFile, 0]]);
  const queue = [changedFile];
  const affectedByDepth = new Map();

  while (queue.length > 0) {
    const current = queue.shift();
    const nextDepth = depths.get(current) + 1;
    const dependents = incoming.get(current) || [];

    for (const dep of dependents) {
      if (depths.has(dep)) continue;
      depths.set(dep, nextDepth);
      if (!affectedByDepth.has(nextDepth)) affectedByDepth.set(nextDepth, []);
      affectedByDepth.get(nextDepth).push(dep);
      queue.push(dep);
    }
  }

  const sortedDepths = Array.from(affectedByDepth.keys()).sort((a, b) => a - b);
  const allAffected = {};
  for (const d of sortedDepths) {
    allAffected[String(d)] = [...affectedByDepth.get(d)].sort();
  }

  const directDependents = allAffected['1'] || [];
  const indirectDependents = sortedDepths
    .filter((d) => d > 1)
    .flatMap((d) => allAffected[String(d)]);

  return {
    changed_file: changedFile,
    direct_dependents: directDependents,
    indirect_dependents: indirectDependents,
    all_affected_files: allAffected,
  };
}

/**
 * Analyze a complete list of `{ path, content, size? }` files into a RepoMind repository object.
 */
export function analyzeRepositoryFiles({
  repoId,
  name,
  sourceType,
  sourceUrl = '',
  rawFiles,
}) {
  const files = [];
  const allSymbols = [];
  const allChunks = [];
  const fileImportsMap = new Map();
  const languageBreakdown = {};

  for (const raw of rawFiles) {
    const cleanPath = raw.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!shouldIncludeFilePath(cleanPath)) continue;

    const language = detectLanguage(cleanPath);
    const content = raw.content || '';
    const lineCount = content ? content.split(/\r?\n/).length : 0;
    const size = raw.size ?? content.length;

    const { symbols, imports } = extractSymbolsFromFile(cleanPath, content, language);
    fileImportsMap.set(cleanPath, imports);
    allSymbols.push(...symbols);

    const fileChunks = chunkCode(content, cleanPath, language, symbols);
    allChunks.push(...fileChunks);

    languageBreakdown[language] = (languageBreakdown[language] || 0) + 1;

    files.push({
      file_path: cleanPath,
      language,
      file_size: size,
      line_count: lineCount,
      content,
      symbols,
      imports,
      symbolCount: symbols.length,
    });
  }

  files.sort((a, b) => a.file_path.localeCompare(b.file_path));
  const graph = buildDependencyGraph(files, fileImportsMap);

  return {
    id: repoId || slugifyRepoId(name),
    name,
    sourceType,
    sourceUrl,
    createdAt: new Date().toISOString(),
    totalFiles: files.length,
    totalSymbols: allSymbols.length,
    totalChunks: allChunks.length,
    languageBreakdown,
    files,
    symbols: allSymbols,
    chunks: allChunks,
    graph,
    indexStatus: {
      state: 'pending', // 'indexed' | 'pending' | 'error' | 'offline'
      indexed: false,
      chunk_count: 0,
      message: 'Ready to index with backend',
    },
  };
}

/**
 * Built-in demo repository matching a realistic multi-module auth + API app
 * (plus the sample_repositories/python_demo structure) for instant testing.
 */
export function createDemoRepositoryFiles() {
  return [
    {
      path: 'auth/password.py',
      content: `import hashlib\nimport hmac\nimport os\n\n\ndef hash_password(password: str, salt: bytes | None = None) -> str:\n    \"\"\"Hash a plaintext password using PBKDF2-HMAC-SHA256.\"\"\"\n    salt_bytes = salt or os.urandom(16)\n    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, 120_000)\n    return f"{salt_bytes.hex()}:{digest.hex()}"\n\n\ndef verify_password(password: str, stored_hash: str) -> bool:\n    \"\"\"Verify a candidate password against a stored PBKDF2 hash.\"\"\"\n    salt_hex, digest_hex = stored_hash.split(":", 1)\n    candidate = hash_password(password, bytes.fromhex(salt_hex)).split(":", 1)[1]\n    return hmac.compare_digest(candidate, digest_hex)\n`,
    },
    {
      path: 'auth/jwt_tokens.py',
      content: `import base64\nimport hashlib\nimport hmac\nimport json\nimport time\n\nTOKEN_TTL_SECONDS = 3600\n\n\ndef create_access_token(user_id: str, role: str, secret: str) -> str:\n    \"\"\"Create a signed bearer token containing user identity and expiry.\"\"\"\n    payload = {\n        "sub": user_id,\n        "role": role,\n        "exp": int(time.time()) + TOKEN_TTL_SECONDS,\n    }\n    encoded = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()\n    sig = hmac.new(secret.encode(), encoded.encode(), hashlib.sha256).hexdigest()\n    return f"{encoded}.{sig}"\n\n\ndef verify_access_token(token: str, secret: str) -> dict | None:\n    \"\"\"Verify token signature and expiration timestamp.\"\"\"\n    if "." not in token:\n        return None\n    encoded, sig = token.rsplit(".", 1)\n    expected = hmac.new(secret.encode(), encoded.encode(), hashlib.sha256).hexdigest()\n    if not hmac.compare_digest(sig, expected):\n        return None\n    payload = json.loads(base64.urlsafe_b64decode(encoded.encode()).decode())\n    if payload.get("exp", 0) < int(time.time()):\n        return None\n    return payload\n`,
    },
    {
      path: 'db/user_store.py',
      content: `from dataclasses import dataclass\n\n\n@dataclass\nclass UserRecord:\n    user_id: str\n    email: str\n    password_hash: str\n    role: str = "developer"\n\n\nclass UserRepository:\n    \"\"\"In-memory repository simulating database persistence for users.\"\"\"\n\n    def __init__(self):\n        self._users: dict[str, UserRecord] = {}\n\n    def save_user(self, user: UserRecord) -> None:\n        self._users[user.email.lower()] = user\n\n    def find_by_email(self, email: str) -> UserRecord | None:\n        return self._users.get(email.lower())\n`,
    },
    {
      path: 'auth/login_service.py',
      content: `from auth.jwt_tokens import create_access_token\nfrom auth.password import hash_password, verify_password\nfrom db.user_store import UserRecord, UserRepository\n\n\nclass AuthService:\n    \"\"\"Coordinates user registration, credential verification, and login tokens.\"\"\"\n\n    def __init__(self, user_repo: UserRepository, jwt_secret: str):\n        self.user_repo = user_repo\n        self.jwt_secret = jwt_secret\n\n    def register_user(self, user_id: str, email: str, password: str) -> UserRecord:\n        hashed = hash_password(password)\n        record = UserRecord(user_id=user_id, email=email, password_hash=hashed)\n        self.user_repo.save_user(record)\n        return record\n\n    def authenticate(self, email: str, password: str) -> dict:\n        user = self.user_repo.find_by_email(email)\n        if user is None or not verify_password(password, user.password_hash):\n            raise PermissionError("Invalid email or password")\n        token = create_access_token(user.user_id, user.role, self.jwt_secret)\n        return {"access_token": token, "user_id": user.user_id, "role": user.role}\n`,
    },
    {
      path: 'api/auth_routes.py',
      content: `from auth.jwt_tokens import verify_access_token\nfrom auth.login_service import AuthService\n\n\ndef handle_login(auth_service: AuthService, payload: dict) -> dict:\n    \"\"\"HTTP controller entry point for POST /login.\"\"\"\n    email = payload.get("email", "").strip()\n    password = payload.get("password", "")\n    if not email or not password:\n        return {"status": 400, "error": "Email and password are required"}\n    try:\n        session = auth_service.authenticate(email, password)\n        return {"status": 200, "data": session}\n    except PermissionError as exc:\n        return {"status": 401, "error": str(exc)}\n\n\ndef require_authenticated_user(auth_header: str, secret: str) -> dict:\n    token = auth_header.removeprefix("Bearer ").strip()\n    claims = verify_access_token(token, secret)\n    if not claims:\n        raise PermissionError("Unauthorized token")\n    return claims\n`,
    },
    {
      path: 'main.py',
      content: `from api.auth_routes import handle_login, require_authenticated_user\nfrom auth.login_service import AuthService\nfrom db.user_store import UserRepository\n\n\ndef bootstrap_application(secret: str = "dev-secret") -> AuthService:\n    \"\"\"Wire repository and authentication service at startup.\"\"\"\n    repo = UserRepository()\n    service = AuthService(user_repo=repo, jwt_secret=secret)\n    service.register_user("u_01", "dev@repomind.ai", "secure-pass-123")\n    return service\n\n\nif __name__ == "__main__":\n    svc = bootstrap_application()\n    response = handle_login(svc, {"email": "dev@repomind.ai", "password": "secure-pass-123"})\n    if response["status"] == 200:\n        claims = require_authenticated_user(f"Bearer {response['data']['access_token']}", "dev-secret")\n        print("Authenticated user:", claims["sub"])\n`,
    },
  ];
}
