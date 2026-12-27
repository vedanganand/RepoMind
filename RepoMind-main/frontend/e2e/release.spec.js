import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';

test('sample ZIP: upload, explorer, graph, chat configuration error, reindex, reload, delete', async ({page, request}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const zip = execFileSync('python', ['-c',
    "import io,zipfile,pathlib,sys; b=io.BytesIO(); z=zipfile.ZipFile(b,'w'); [z.write(p,p.name) for p in pathlib.Path('../sample_repositories/python_demo').glob('*.py')]; z.close(); sys.stdout.buffer.write(b.getvalue())"]);
  await page.goto('/upload');
  const uploadResponse = page.waitForResponse(r => r.url().endsWith('/api/repositories/upload'));
  await page.locator('input[type=file][accept=".zip"]').setInputFiles({name:'release-sample.zip', mimeType:'application/zip', buffer:zip});
  const response = await uploadResponse;
  expect(response.status(), await response.text()).toBe(200);
  const {repo_id: repoId} = await response.json();
  try {
    await expect(page).toHaveURL(/dashboard/);
    const card = page.locator('.repo-card').filter({hasText:repoId});
    await card.getByRole('button', {name:'Explorer', exact:true}).click();
    await page.getByRole('button', {name:/greetings.py/}).click();
    await expect(page.locator('.code-table')).toContainText('say_hello');
    await page.getByPlaceholder('Filter functions...').fill('say_hello');
    await expect(page.locator('.outline-item')).toHaveCount(1);
    await page.locator('.outline-item').click();
    await expect(page.locator('.code-line-highlighted').first()).toBeVisible();
    expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
    await page.getByRole('button', {name:'View Graph'}).click();
    await expect(page.locator('.graph-node-group')).toHaveCount(2);
    await page.getByLabel('Target Module').selectOption('greetings.py');
    await expect(page.locator('.impact-safe-box')).toBeVisible();
    await page.getByRole('link', {name:'AI Chat', exact:true}).click();
    await page.locator('.chat-input').fill('How does say_hello work?');
    const ask = page.waitForResponse(r => r.url().endsWith('/api/questions/ask'));
    await page.getByRole('button', {name:'Ask', exact:true}).click();
    const askResponse = await ask;
    // No credential is required for this release check; live answer quality is a separate gate.
    expect(askResponse.status()).toBe(503);
    await expect(page.locator('.chat-messages-list')).toContainText('GEMINI_API_KEY');
    expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
    await page.getByRole('link', {name:'Dashboard', exact:true}).click();
    const sync = page.waitForResponse(r => r.url().endsWith(`/${repoId}/reindex`));
    await card.getByRole('button', {name:'Sync', exact:true}).click();
    expect((await sync).status()).toBe(200);
    // A new browser context has no local cache: backend list restores the repository.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator('.repo-card').filter({hasText:repoId})).toBeVisible();
    const deletion = page.waitForResponse(r => r.request().method() === 'DELETE' && r.url().endsWith(`/${repoId}`));
    await card.getByTitle('Remove repository', {exact:true}).click();
    expect((await deletion).status()).toBe(200);
    await expect(card).toHaveCount(0);
    expect((await request.get(`http://localhost:8000/api/repositories/${repoId}/index-status`)).status()).toBe(404);
    expect(errors).toEqual([]);
  } finally {
    await request.delete(`http://localhost:8000/api/repositories/${repoId}`);
  }
});

test('GitHub job UI uses backend contract without browser GitHub requests', async ({page,request}) => {
  const setup=await request.post('http://127.0.0.1:8000/api/repositories/import',{data:{name:'github-ui-fixture',files:[{path:'main.py',content:'def hello():\n    return 42\n'}]}});
  expect(setup.status()).toBe(200);
  const uploaded=await setup.json();
  const external=[];
  page.on('request',req=>{if (/api.github.com|raw.githubusercontent.com/.test(req.url())) external.push(req.url());});
  await page.route('**/api/repositories/github',route=>route.fulfill({status:202,json:{job_id:'fixture-job',status:'queued'}}));
  await page.route('**/api/jobs/fixture-job',route=>route.fulfill({json:{job_id:'fixture-job',status:'completed',stage:'Completed',result:uploaded,preview:{full_name:'audit/sample',default_branch:'develop',branch:'develop'}}}));
  try {
    await page.goto('/upload');
    await page.getByRole('button',{name:'Connect GitHub',exact:true}).click();
    await page.getByLabel(/Public GitHub Repository URL/).fill('audit/sample');
    const posted=page.waitForRequest(req=>req.url().endsWith('/api/repositories/github') && req.method()==='POST');
    await page.getByRole('button',{name:'Connect & Analyze Repository'}).click();
    expect((await posted).postDataJSON().repository_url).toBe('audit/sample');
    await expect(page).toHaveURL(/dashboard/);
    await expect(page.locator('.repo-card').filter({hasText:uploaded.repo_id})).toBeVisible();
    expect(external).toEqual([]);
  } finally {await request.delete(`http://127.0.0.1:8000/api/repositories/${uploaded.repo_id}`);}
});

test('mobile upload and dashboard fit viewport', async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  for (const route of ['/upload', '/dashboard']) {
    await page.goto(route);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('landing, upload and dashboard accessibility', async ({page}) => {
  for (const route of ['/', '/upload', '/dashboard']) {
    await page.goto(route);
    const results = await new AxeBuilder({page}).analyze();
    expect(results.violations.map(v => ({id:v.id, nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  }
});

test('demo imports persisted sources and computes real impact', async ({page, request}) => {
  await page.goto('/upload');
  const imported = page.waitForResponse(r => r.url().endsWith('/api/repositories/import'));
  await page.getByRole('button', {name:'Load Demo Codebase'}).click();
  const response = await imported;
  expect(response.status(), await response.text()).toBe(200);
  const {repo_id:repoId} = await response.json();
  try {
    await expect(page).toHaveURL(/dashboard/);
    await page.locator('.repo-card').filter({hasText:repoId}).getByRole('button', {name:'Graph', exact:true}).click();
    await expect(page.locator('.graph-node-group')).toHaveCount(6);
    await page.getByLabel('Target Module').selectOption('auth/password.py');
    await expect(page.locator('.impact-depths')).toContainText('auth/login_service.py');
    const results = await new AxeBuilder({page}).analyze();
    expect(results.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await request.delete(`http://localhost:8000/api/repositories/${repoId}`); }
});

test('local folder ingestion handles a reachable dependency cycle', async ({page,request}) => {
  const folder = mkdtempSync(join(tmpdir(), 'repomind-release-'));
  writeFileSync(join(folder, 'main.py'), 'import first\ndef main():\n    return first.run()\n');
  writeFileSync(join(folder, 'first.py'), 'import second\ndef run():\n    return 1\n');
  writeFileSync(join(folder, 'second.py'), 'import first\ndef run():\n    return 2\n');
  let repoId;
  try {
    await page.goto('/upload');
    await page.getByRole('button', {name:'Local Folder',exact:true}).click();
    const imported = page.waitForResponse(r=>r.url().endsWith('/api/repositories/import'));
    await page.locator('input[webkitdirectory]').setInputFiles(folder);
    const response = await imported;
    expect(response.status(), await response.text()).toBe(200);
    repoId = (await response.json()).repo_id;
    await expect(page).toHaveURL(/dashboard/);
    await page.locator('.repo-card').filter({hasText:repoId}).getByRole('button', {name:'Graph',exact:true}).click();
    await expect(page.locator('.graph-node-group')).toHaveCount(3);
    await page.getByLabel('Target Module').selectOption('first.py');
    await expect(page.locator('.impact-depths')).toContainText('main.py');
    await page.getByLabel('Filter modules').fill('first');
    await expect(page.locator('.graph-node-group')).toHaveCount(1);
    await page.locator('.graph-node-group').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', {name:'Reset',exact:true}).click();
  } finally {
    if (repoId) await request.delete(`http://localhost:8000/api/repositories/${repoId}`);
    rmSync(folder, {recursive:true, force:true});
  }
});

if (process.env.LIVE_GITHUB_URL) {
  test('live public GitHub URL completes a real archive job and opens graph',async({page,request})=>{
    let repoId,jobId;
    try {
      await page.goto('/upload');
      await page.getByRole('button',{name:'Connect GitHub',exact:true}).click();
      await page.getByLabel(/Public GitHub Repository URL/).fill(process.env.LIVE_GITHUB_URL);
      const created=page.waitForResponse(r=>r.url().endsWith('/api/repositories/github')&&r.request().method()==='POST');
      await page.getByRole('button',{name:'Connect & Analyze Repository'}).click();
      const submitted=await created;
      expect(submitted.status()).toBe(202);
      jobId=(await submitted.json()).job_id;
      for(let i=0;i<240;i++){
        const job=await (await request.get(`http://127.0.0.1:8000/api/jobs/${jobId}`)).json();
        expect(job.status,JSON.stringify(job.error)).not.toBe('failed');
        if(job.status==='completed'){repoId=job.result.repo_id;break;}
        await page.waitForTimeout(500);
      }
      expect(repoId).toBeTruthy();
      await expect(page).toHaveURL(/dashboard/);
      const card=page.locator('.repo-card').filter({hasText:repoId});
      await card.getByRole('button',{name:'Graph',exact:true}).click();
      expect(await page.locator('.graph-node-group').count()).toBeGreaterThan(0);
      await expect(page.getByLabel('Target Module')).toBeVisible();
    } finally {
      if(repoId) await request.delete(`http://127.0.0.1:8000/api/repositories/${repoId}`);
      else if(jobId) await request.delete(`http://127.0.0.1:8000/api/jobs/${jobId}`);
    }
  });
}
