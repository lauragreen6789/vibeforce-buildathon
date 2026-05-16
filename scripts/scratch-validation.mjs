import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SCREENSHOTS_DIR = join(process.cwd(), 'screenshots');
const VIEWPORT = { width: 1440, height: 900 };
const SCRATCH_HEADLESS = process.env.SCRATCH_HEADLESS === '1';
const SLOW_MO = Number(process.env.PLAYWRIGHT_SLOW_MO ?? 0);
const UI_PAUSE = Number(process.env.SCRATCH_UI_PAUSE_MS ?? 900);
const COMPANY_LOCATOR_VISIBLE_MS = Number(process.env.COMPANY_LOCATOR_VISIBLE_MS ?? 15000);
const COMPANY_FILL_MS = Number(process.env.COMPANY_FILL_MS ?? 8000);
const NEW_LEAD_FORM_READY_MS = Number(process.env.NEW_LEAD_FORM_READY_MS ?? 30000);
const PICKLIST_OPEN_MS = Number(process.env.PICKLIST_OPEN_MS ?? 5000);
const PICKLIST_OPTION_MS = Number(process.env.PICKLIST_OPTION_MS ?? 8000);
const KEYSTROKE_DELAY_MS = Number(process.env.KEYSTROKE_DELAY_MS ?? 0);

const results = {};

function sfJson(args) {
  const out = execSync(`sf ${args} --json`, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024
  });
  const parsed = JSON.parse(out);
  if (parsed.status !== 0 && parsed.status !== undefined) {
    throw new Error(parsed.message || `sf ${args} failed`);
  }
  return parsed.result ?? parsed;
}

function sfQuery(soql) {
  const encoded = soql.replace(/"/g, '\\"');
  const result = sfJson(`data query --query "${encoded}"`);
  return result;
}

function countRoutedLeads() {
  const result = sfQuery("SELECT COUNT() FROM Lead WHERE Routing_Status__c = 'Routed'");
  return result.totalSize ?? result.records?.[0]?.expr0 ?? 0;
}

function resolveLexBase(instanceUrl) {
  const base = instanceUrl.replace(/\/$/, '');
  return base.replace('.my.salesforce.com', '.lightning.force.com');
}

function getOrgContext() {
  const display = sfJson('org display');
  const open = sfJson('org open --url-only');
  const instanceUrl = display.instanceUrl;
  return {
    lexBase: resolveLexBase(instanceUrl),
    frontdoor: open.url
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logStep(n, title) {
  console.log(`Executing: Step ${n} — ${title}`);
}

function pass(step, message) {
  results[step] = { ok: true, message };
  console.log(`  ✅ ${message}`);
}

function fail(step, message) {
  results[step] = { ok: false, message };
  console.error(`  ❌ ${message}`);
}

async function screenshot(page, name) {
  mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const path = join(SCREENSHOTS_DIR, name);
  await page.screenshot({ path, fullPage: true });
  console.log(`  📸 Saved ${path}`);
}

async function waitForLexShell(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForSelector(
    'one-appnav, .slds-global-header, [data-aura-class="oneHeader"]',
    { timeout: 60000 }
  ).catch(() => page.waitForSelector('body', { timeout: 10000 }));
  await sleep(UI_PAUSE);
}

async function findNewLeadComposer(page) {
  const frames = page.frames();
  for (const frame of frames) {
    const first = frame.locator('input[placeholder="First Name"]');
    if ((await first.count()) > 0) {
      return frame;
    }
  }
  const mainFirst = page.locator('input[placeholder="First Name"]');
  if ((await mainFirst.count()) > 0) {
    return page;
  }
  throw new Error('Could not find New Lead composer (First Name placeholder)');
}

async function fillField(root, selectors, value) {
  for (const selector of selectors) {
    const loc = root.locator(selector).first();
    if ((await loc.count()) > 0) {
      await loc.waitFor({ state: 'visible', timeout: COMPANY_LOCATOR_VISIBLE_MS });
      await loc.click();
      await loc.fill('');
      if (KEYSTROKE_DELAY_MS > 0) {
        await loc.type(value, { delay: KEYSTROKE_DELAY_MS });
      } else {
        await loc.fill(value);
      }
      return;
    }
  }
  throw new Error(`Could not fill field with value "${value}"`);
}

async function selectPicklist(root, fieldName, labelText, apiValue) {
  const attempts = [
    () => root.locator(`lightning-input-field[field-name="${fieldName}"]`),
    () => root.getByLabel(labelText, { exact: false }),
    () => root.locator(`[data-field="${fieldName}"]`),
    () => root.getByRole('combobox', { name: new RegExp(labelText, 'i') })
  ];

  let combobox = null;
  for (const attempt of attempts) {
    const loc = attempt().first();
    if ((await loc.count()) > 0) {
      combobox = loc;
      break;
    }
  }

  if (!combobox) {
    const allCombos = root.getByRole('combobox');
    const count = await allCombos.count();
    for (let i = 0; i < count; i++) {
      const combo = allCombos.nth(i);
      const aria = (await combo.getAttribute('aria-label')) || '';
      if (aria.toLowerCase().includes(labelText.toLowerCase())) {
        combobox = combo;
        break;
      }
    }
  }

  if (!combobox) {
    throw new Error(`Picklist not found for ${fieldName}`);
  }

  await combobox.scrollIntoViewIfNeeded();
  await combobox.click();
  await sleep(UI_PAUSE);

  const optionSelectors = [
    root.getByRole('option', { name: apiValue }),
    root.locator(`lightning-base-combobox-item[data-value="${apiValue}"]`),
    root.getByText(apiValue, { exact: true })
  ];

  for (const optSel of optionSelectors) {
    const opt = optSel.first();
    if ((await opt.count()) > 0) {
      await opt.waitFor({ state: 'visible', timeout: PICKLIST_OPTION_MS });
      await opt.click();
      await sleep(UI_PAUSE);
      await root.locator('body').click({ position: { x: 10, y: 10 } }).catch(() => {});
      return;
    }
  }

  throw new Error(`Option ${apiValue} not found for ${fieldName}`);
}

async function clickSave(root, page) {
  const saveSelectors = [
    root.getByRole('button', { name: /^Save$/i }),
    root.locator('button.slds-button_brand').filter({ hasText: 'Save' }),
    root.locator('button[title="Save"]'),
    page.getByRole('button', { name: /^Save$/i })
  ];
  for (const sel of saveSelectors) {
    const btn = sel.first();
    if ((await btn.count()) > 0 && (await btn.isVisible())) {
      await btn.click();
      return;
    }
  }
  throw new Error('Save button not found');
}

async function pollNewTestLead(maxMs = 55000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const result = sfQuery(
      "SELECT Id, Routing_Region__c, Routing_Status__c FROM Lead WHERE FirstName = 'Test' AND LastName = 'Test' AND Company = 'Test' ORDER BY CreatedDate DESC LIMIT 1"
    );
    const row = result.records?.[0];
    if (row?.Routing_Region__c === 'USA_East' && row?.Routing_Status__c === 'Routed') {
      return row.Id;
    }
    await sleep(2000);
  }
  return null;
}

async function waitForLeadInWorkspace(page, leadId) {
  const refreshSelectors = [
    'lightning-button-icon[title="Refresh"]',
    'lightning-button-icon[alternative-text="Refresh"]',
    'button[title="Refresh"]'
  ];
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    for (const sel of refreshSelectors) {
      const btn = page.locator(sel).first();
      if ((await btn.count()) > 0 && (await btn.isVisible())) {
        await btn.click().catch(() => {});
        break;
      }
    }
    await sleep(UI_PAUSE);
    const rowText = page.locator('lightning-datatable, c-lead-routing-panel');
    if ((await rowText.count()) > 0) {
      const body = await page.content();
      if (body.includes(leadId.substring(0, 15)) || body.includes('Test Test')) {
        return true;
      }
    }
  }
  return false;
}

async function main() {
  let browser;
  let page;
  let routedBaseline = 0;
  let playwrightLeadId = null;

  try {
    const { lexBase, frontdoor } = getOrgContext();
    console.log(`LEX_BASE resolved from default org: ${lexBase}`);

    browser = await chromium.launch({
      headless: SCRATCH_HEADLESS,
      slowMo: SLOW_MO
    });
    const context = await browser.newContext({ viewport: VIEWPORT });
    page = await context.newPage();

    // STEP 1 — LOGIN
    logStep(1, 'Login via frontdoor');
    try {
      await page.goto(frontdoor, { waitUntil: 'domcontentloaded', timeout: 90000 });
      if (page.url().includes('/lightning/setup/')) {
        await page.goto(`${lexBase}/lightning/page/home`, {
          waitUntil: 'domcontentloaded',
          timeout: 90000
        });
      }
      await waitForLexShell(page);
      await screenshot(page, '01-login.png');
      pass(1, 'Logged into Lightning Experience');
    } catch (err) {
      fail(1, err.message);
      throw err;
    }

    // STEP 2 — WORKSPACE
    logStep(2, 'Open Lead Routing Workspace');
    try {
      await page.goto(`${lexBase}/lightning/n/Lead_Routing_Workspace`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000
      });
      await waitForLexShell(page);
      await page
        .waitForSelector('c-lead-routing-panel, lightning-datatable, .slds-card', {
          timeout: 30000
        })
        .catch(() => {});
      await screenshot(page, '02-workspace.png');
      pass(2, 'Lead Routing Workspace loaded');
    } catch (err) {
      fail(2, err.message);
      throw err;
    }

    // STEP 3 — ROUTED COUNT BASELINE
    logStep(3, 'Routed lead baseline via CLI');
    try {
      routedBaseline = countRoutedLeads();
      if (routedBaseline < 6) {
        throw new Error(`Expected at least 6 routed leads, found ${routedBaseline}`);
      }
      console.log(`Step 3: ${routedBaseline} routed lead(s) before UI create (seed ≥6)`);
      await screenshot(page, '03-seed.png');
      pass(3, `Routed baseline ${routedBaseline} (seed ≥6)`);
    } catch (err) {
      fail(3, err.message);
      throw err;
    }

    // STEP 4 — LEADS LIST
    logStep(4, 'Open Leads list');
    try {
      await page.goto(`${lexBase}/lightning/o/Lead/list?filterName=__Recent`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000
      });
      await waitForLexShell(page);
      await page.waitForSelector('table, lightning-datatable, .listViewContainer', {
        timeout: 30000
      }).catch(() => {});
      await screenshot(page, '04-leads.png');
      pass(4, 'Leads list displayed');
    } catch (err) {
      fail(4, err.message);
      throw err;
    }

    // STEP 5 — CREATE + PROOF
    logStep(5, 'Create lead and verify workspace dashboard');
    try {
      await page.goto(`${lexBase}/lightning/o/Lead/new`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000
      });
      await page
        .waitForSelector('input[placeholder="First Name"]', { timeout: NEW_LEAD_FORM_READY_MS })
        .catch(() => {});
      await sleep(UI_PAUSE);

      const composer = await findNewLeadComposer(page);

      await fillField(composer, ['input[placeholder="First Name"]'], 'Test');
      await fillField(composer, ['input[placeholder="Last Name"]'], 'Test');
      await fillField(
        composer,
        [
          'lightning-input-field[field-name="Company"] input',
          'input[name="Company"]',
          'input[placeholder="Company"]',
          'label:has-text("Company") + * input'
        ],
        'Test'
      );

      await selectPicklist(composer, 'Routing_Region__c', 'Routing Region', 'USA_East');
      await selectPicklist(composer, 'Routing_Status__c', 'Routing Status', 'Routed');

      await clickSave(composer, page);
      await sleep(UI_PAUSE * 2);

      await page.goto(`${lexBase}/lightning/n/Lead_Routing_Workspace`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000
      });
      await waitForLexShell(page);

      playwrightLeadId = await pollNewTestLead(55000);
      if (!playwrightLeadId) {
        throw new Error('CLI poll did not find Test/Test lead stamped Routed with USA_East');
      }
      console.log(`  PLAYWRIGHT_LEAD_ID=${playwrightLeadId}`);

      const visible = await waitForLeadInWorkspace(page, playwrightLeadId);
      if (!visible) {
        throw new Error('Lead not visible in workspace datatable after refresh');
      }

      const afterCreate = countRoutedLeads();
      if (afterCreate !== routedBaseline + 1) {
        throw new Error(
          `Routed count expected ${routedBaseline + 1}, got ${afterCreate}`
        );
      }
      console.log(
        `  Confirmation: routed tally ${routedBaseline} → ${afterCreate}`
      );

      await screenshot(page, '05-workspace-dashboard.png');
      pass(
        5,
        `Created lead ${playwrightLeadId}; routed count ${routedBaseline} → ${afterCreate}`
      );
    } catch (err) {
      fail(5, err.message);
      throw err;
    }

    // STEP 6 — CLI GUARD
    logStep(6, 'CLI guard — no regressions');
    try {
      const guardCount = countRoutedLeads();
      if (guardCount !== routedBaseline + 1) {
        throw new Error(
          `Guard count expected ${routedBaseline + 1}, got ${guardCount}`
        );
      }
      pass(6, `Routed count stable at ${guardCount}`);
    } catch (err) {
      fail(6, err.message);
      throw err;
    }

    // STEP 7 — RECORD PAGE
    logStep(7, 'Lead record view');
    try {
      await page.goto(`${lexBase}/lightning/r/Lead/${playwrightLeadId}/view`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000
      });
      await waitForLexShell(page);
      await screenshot(page, '07-lead-record.png');
      pass(7, `Lead record ${playwrightLeadId} opened`);
    } catch (err) {
      fail(7, err.message);
      throw err;
    }
  } catch (err) {
    if (err.message?.includes('Target page, context or browser has been closed')) {
      fail('runtime', 'Chromium closed before validation finished');
    }
    console.error(err);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  console.log('\nPlaywright validation complete.\nResults:');
  const labels = {
    1: 'Login',
    2: 'Workspace loaded',
    3: 'Routed baseline (≥6 seeded)',
    4: 'Leads tab',
    5: 'Create lead + workspace dashboard',
    6: `CLI (${routedBaseline}→${routedBaseline + 1})`,
    7: 'Lead record view'
  };
  let exitCode = 0;
  for (const step of [1, 2, 3, 4, 5, 6, 7]) {
    const r = results[step];
    const mark = r?.ok ? '✅' : '❌';
    if (!r?.ok) exitCode = 1;
    console.log(`  Step ${step}: ${labels[step]} — ${mark} ${r?.message ?? 'not run'}`);
  }
  console.log(`\nScreenshots saved to: screenshots/`);
  process.exit(exitCode);
}

main();
