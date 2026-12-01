// Temporary: writes down what the rows pages draw, for two builds to be compared.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, type Page, type Route } from '@playwright/test';
import { forgeHealth } from './forge-health-helper';
import { test } from './server-fixture';

const OUT = process.env.COMPARE_OUT ?? 'compare-out';
const NOW = new Date('2026-06-01T12:00:00Z');
const ago = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();

function pr(number: number, over: Record<string, unknown> = {}) {
  return {
    forge: 'github',
    repo: 'example-org/api-gateway',
    number,
    title: `Pull request ${number}`,
    url: `https://example.com/pull/${number}`,
    author: 'demo-user',
    authorUrl: 'https://example.com/demo-user',
    draft: false,
    kind: 'regular',
    ci: 'success',
    checks: { passed: 13, running: 0, waiting: 0, failed: 0 },
    labels: [],
    createdAt: ago(3000 + number),
    updatedAt: ago(number),
    mergeStatus: 'mergeable',
    behind: false,
    stack: null,
    stackedOn: null,
    stackChildren: [],
    baseBranch: 'main',
    headBranch: `branch-${number}`,
    crossRepository: false,
    allowedActions: [{ action: 'merge', primary: true }, { action: 'close' }],
    ...over,
  };
}

const issue = (relation: string, number: number, over = {}) => ({
  relation,
  repo: 'example-org/api-gateway',
  number,
  title: `Issue ${number} with a title of some length`,
  url: `https://example.com/issues/${number}`,
  pageUrl: `/issues.html?issue=github/example-org/api-gateway/${number}`,
  tracked: true,
  ...over,
});
const blocked = (code: string, message: string) => [
  { action: 'merge', blocked: { code, message, next: 'Do the next thing' } },
  { action: 'close' },
];
const LONG =
  'fix(parser): handle nested lists with mixed indentation and a very long title that has to wrap or be cut somewhere along the row';

function pulls(kind: string, base: number) {
  const k = (n: number, over: Record<string, unknown> = {}) =>
    pr(base + n, { kind, ...over });
  return [
    k(1, { title: 'chore(main): release 1.2.3' }),
    k(2, { title: 'chore(main): release 2.0.0', behind: true, reviewComments: 4, unresolvedThreads: 1 }),
    k(3, { title: LONG, labels: [{ name: 'bug', color: 'd73a4a' }, { name: 'needs-review', color: 'fbca04' }, { name: 'a-very-long-label-name-here', color: '000000' }, { name: 'fourth', color: 'ffffff' }] }),
    k(4, { closesIssues: [issue('closes', 11), issue('closes', 12), issue('closes', 13)], refsIssues: [issue('refs', 14)], conversationComments: 3 }),
    k(5, { ci: 'pending', checks: { passed: 4, running: 2, waiting: 3, failed: 0 }, allowedActions: blocked('blocked_by_protection', 'A required review is missing') }),
    k(6, { mergeStatus: 'conflicting', conflictConfirmed: true, conflictFiles: ['a.txt', 'b.md', 'c', 'd'], status: { code: 'conflict', message: 'Merge conflict' }, allowedActions: blocked('conflict', 'Merge conflict') }),
    k(7, { mergeStatus: 'conflicting', conflictConfirmed: false, status: { code: 'conflict', message: 'Conflict not confirmed' }, allowedActions: blocked('conflict', 'Conflict not confirmed') }),
    k(8, { behind: true, mergeStatus: 'blocked', reviewComments: 2, status: { code: 'behind', message: 'Behind the base branch', action: 'update_branch' }, allowedActions: [{ action: 'update_branch', primary: true }, { action: 'close' }] }),
    k(9, { behind: true, allowedActions: [{ action: 'merge', primary: true }, { action: 'update_branch' }, { action: 'close' }] }),
    k(10, { ci: 'failure', checks: { passed: 8, running: 0, waiting: 0, failed: 3 }, mergeStatus: 'blocked', status: { code: 'checks_failing', message: 'Checks are failing' }, allowedActions: blocked('checks_failing', 'Checks are failing') }),
    k(11, { ci: 'none', checks: { passed: 0, running: 0, waiting: 0, failed: 0 }, awaitingWorkflowApproval: true, mergeStatus: 'checking' }),
    k(12, { ci: 'pending', checks: { passed: 1, running: 1, waiting: 0, failed: 0 }, autoMergeEnabled: true, autoMerge: { state: 'waiting', code: 'checks_pending', message: 'Waiting for checks' }, allowedActions: [{ action: 'cancel_auto_merge', primary: true }, { action: 'close' }] }),
    k(13, { ci: 'failure', checks: { passed: 1, running: 0, waiting: 0, failed: 1 }, autoMergeEnabled: true, autoMerge: { state: 'stopped', code: 'checks_failing', message: 'A check failed' }, allowedActions: [{ action: 'cancel_auto_merge', primary: true }, ...blocked('checks_failing', 'Checks are failing')] }),
    k(14, { behind: true, queued: { id: `q${base}`, action: 'update_branch', forge: 'github', fullName: 'example-org/api-gateway', number: base + 14, status: 'queued', runAt: ago(-30), createdAt: ago(1) } }),
    k(15, { status: { code: 'forge_unreachable', message: 'The forge is not answering' }, allowedActions: blocked('forge_unreachable', 'The forge is not answering') }),
    k(16, { draft: false, title: 'Bottom of the stack', stack: { position: 1, size: 3 }, stackChildren: [base + 17] }),
    k(17, { title: 'Middle of the stack', stack: { position: 2, size: 3 }, stackedOn: { number: base + 16, url: 'https://example.com/16' }, stackChildren: [base + 18], baseBranch: `branch-${base + 16}`, status: { code: 'stacked', message: 'Stacked. Merge that one first.', next: 'Merge the one below it, then come back to this one' }, allowedActions: blocked('stacked', 'Stacked. Merge that one first.') }),
    k(18, { title: LONG, stack: { position: 3, size: 3 }, stackedOn: { number: base + 17, url: 'https://example.com/17' }, baseBranch: `branch-${base + 17}`, behind: true, status: { code: 'behind', message: 'Behind the base branch', action: 'update_branch' }, allowedActions: [{ action: 'update_branch', primary: true }, { action: 'close' }] }),
  ];
}
const PRS = [...pulls('regular', 100), ...pulls('release', 200), ...pulls('dependency', 300)];

// Every element's attributes, text, box and computed style, ::before and
// ::after too. Comments and empty text nodes are nothing on screen.
const dump = (page: Page, selector: string) =>
  page.evaluate((root) => {
    const style = (el: Element, pseudo?: string) => {
      const s = getComputedStyle(el, pseudo);
      if (pseudo && (s.content === 'none' || s.content === 'normal')) return null;
      const out: string[] = [];
      for (let i = 0; i < s.length; i++) out.push(`${s[i]}:${s.getPropertyValue(s[i] as string)}`);
      // Custom properties are listed in no fixed order.
      return out.sort().join(';');
    };
    const walk = (n: Node, path: string, out: string[]) => {
      if (n.nodeType === Node.TEXT_NODE) {
        if (n.textContent) out.push(`${path} #text ${JSON.stringify(n.textContent)}`);
        return;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return;
      const el = n as Element;
      const name = `${path}>${el.localName}`;
      const attrs = [...el.attributes].map((a) => `${a.name}=${JSON.stringify(a.value)}`).sort();
      const b = el.getBoundingClientRect();
      out.push(`${name} ${attrs.join(' ')}`);
      out.push(`${name} box ${[b.x, b.y, b.width, b.height].map((v) => v.toFixed(2)).join(' ')}`);
      out.push(`${name} style ${style(el)}`);
      for (const p of ['::before', '::after']) {
        const s = style(el, p);
        if (s) out.push(`${name} ${p} ${s}`);
      }
      // Adjacent text nodes read as one on screen.
      let text = '';
      let i = 0;
      const flush = () => {
        // Blank text between the list's own blocks draws nothing.
        if (text && (path || text.trim())) out.push(`${name} #text ${JSON.stringify(text)}`);
        text = '';
      };
      for (const c of el.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) text += c.textContent;
        else if (c.nodeType === Node.ELEMENT_NODE) {
          flush();
          walk(c, `${name}[${i++}]`, out);
        }
      }
      flush();
    };
    const out: string[] = [];
    const top = document.querySelector(root);
    if (top) walk(top, '', out);
    // Generated ids count up in drawing order: number them by appearance.
    const seen = new Map<string, string>();
    return out.join('\n').replace(/\b(pill-tip-c|c)(\d+)\b(?=["\s-])/g, (m, p) => {
      if (!seen.has(m)) seen.set(m, `${p}#${seen.size}`);
      return seen.get(m) as string;
    });
  }, selector);

mkdirSync(OUT, { recursive: true });
const save = (name: string, data: string | Buffer) => writeFileSync(`${OUT}/${name}`, data);

// The list around the rows: group headings, stacks, dimmed members and pages.
const MIXED = [
  ...pulls('regular', 100),
  ...pulls('regular', 400).map((p) => ({ ...p, forge: 'forgejo', repo: 'example-org/zeta' })),
  ...pulls('regular', 500).map((p) => ({ ...p, repo: 'example-org/alpha' })),
  ...pulls('regular', 600).slice(0, 4).map((p) => ({ ...p, forge: 'forgejo', repo: 'example-org/api-gateway' })),
];
const ISSUES = Array.from({ length: 30 }, (_, i) => ({
  forge: i % 3 ? 'github' : 'forgejo',
  repo: ['example-org/alpha', 'example-org/zeta'][i % 2],
  number: i + 1,
  title: `Issue number ${i + 1}`,
  url: `https://example.com/issues/${i + 1}`,
  author: 'demo-user',
  labels: [],
  createdAt: ago(2000 + i),
  updatedAt: ago(i + 1),
}));

async function openMixed(page: Page, path: string, width: number, rows: string) {
  await page.clock.setFixedTime(NOW);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 900 });
  await page.route('**/api/v1/dashboard/stream*', (r: Route) => r.abort());
  await page.route('**/api/v1/dashboard*', (r: Route) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        generatedAt: NOW.toISOString(),
        forges: [forgeHealth('github'), forgeHealth('forgejo')],
        pullRequests: MIXED,
        issues: ISSUES,
        repos: [...MIXED, ...ISSUES]
          .filter((p) => p.repo !== 'example-org/zeta')
          .map((p) => ({ forge: p.forge, fullName: p.repo, url: `https://git.example.com/${p.repo}`, hasWebhook: p.repo.endsWith('alpha') })),
        hiddenDrafts: 0,
      }),
    }),
  );
  await page.goto(path);
  await expect(page.locator(`${rows} .row`).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
}

for (const [path, prefix] of [['/pull-requests.html', 'pr'], ['/issues.html', 'issue']] as const)
  for (const groupBy of ['', 'repo', 'forge'])
    for (const width of [360, 1280])
      test(`list ${prefix} ${groupBy || 'flat'} ${width}`, async ({ page }) => {
        test.setTimeout(90_000);
        const rows = `#${prefix}-rows`;
        // The controls are on the page itself only on a wide window.
        await openMixed(page, path, 1280, rows);
        const name = `list-${prefix}-${groupBy || 'flat'}-${width}`;
        const take = async (step: string) => {
          await page.waitForTimeout(600);
          console.log(name, step, 'scrollY wide', await page.evaluate(() => window.scrollY));
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(600);
          console.log(name, step, 'scrollY narrow', await page.evaluate(() => window.scrollY));
          // Compared from the top: where the page is scrolled is logged above.
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(200);
          save(`${name}-${step}.dom.txt`, `${await dump(page, rows)}\n${await dump(page, `#${prefix}-pagination`)}`);
          save(`${name}-${step}.png`, await page.screenshot({ fullPage: true, animations: 'disabled' }));
          save(`${name}-${step}.focus.txt`, await page.evaluate(() => `${document.activeElement?.localName} ${document.activeElement?.textContent?.slice(0, 60)}`));
          console.log(name, step, await page.evaluate((r) => ['.row', '.group-heading', '.group-callout', '.group-host', '.group-sync.webhook', '.stack-group', '.stack-dim'].map((s) => `${s}=${document.querySelectorAll(`${r} ${s}`).length}`).join(' '), rows));
          await page.setViewportSize({ width: 1280, height: 900 });
        };
        if (groupBy) {
          await page.locator('#shared-group-select').selectOption(groupBy);
          await expect(page.locator(`${rows} .group-heading`).first()).toBeVisible();
          await take('grouped');
        } else {
          await take('first');
          await page.locator(`#${prefix}-page-size`).selectOption('10');
          await take('ten');
          const next = page.locator(`#${prefix}-pagination-pages button`, { hasText: 'Next' });
          if (await next.isVisible()) {
            await next.focus();
            await page.keyboard.press('Enter');
            await take('second');
            // The last page by its number, then back with Previous.
            await page.locator(`#${prefix}-pagination-pages .pagination-page`).last().evaluate((b: HTMLElement) => { b.focus(); b.click(); });
            await take('last');
            const prev = page.locator(`#${prefix}-pagination-pages button`, { hasText: 'Previous' });
            for (let i = 0; i < 8 && (await prev.isEnabled()); i++) await prev.evaluate((b: HTMLElement) => { b.focus(); b.click(); });
            await take('back');
          }
        }
        await page.locator('.filter-bar .col-filter[data-col="title"]').first().fill(prefix === 'pr' ? 'Middle of the stack' : 'number 2', { timeout: 10_000 });
        await take('filtered');
        await page.locator('.filter-bar .col-filter[data-col="title"]').first().fill('nothing matches this', { timeout: 10_000 });
        await take('none');
      });
