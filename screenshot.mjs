import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import {
  ensureOutputDirs,
  getThumbnailPage,
  listHtmlPages,
  maxPageHeight,
  pageTimeout,
  pageWebpPath,
  projectPreviewDir,
  thumbnailWebpPath,
  thumbnailWidth,
  viewport,
  webpQuality,
  workspaceRoot,
} from './config.mjs';
import { chromium } from 'playwright';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const httpServer = require('http-server');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(port);
      });
    });
    server.on('error', reject);
  });
}

export async function startStaticServer() {
  const port = await getFreePort();
  const server = httpServer.createServer({
    root: workspaceRoot,
    cache: -1,
    cors: true,
    headers: {
      'Cache-Control': 'no-store',
    },
  });

  await new Promise((resolve, reject) => {
    server.listen(port, '127.0.0.1', () => resolve());
    server.server?.on?.('error', reject);
  });

  return {
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise((resolve, reject) => {
        server.server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
        server.server.closeAllConnections?.();
      });
    },
  };
}

function shouldSkipCapture(htmlPath, outputPath, force) {
  if (force) {
    return false;
  }
  if (!fs.existsSync(outputPath)) {
    return false;
  }

  const htmlStat = fs.statSync(htmlPath);
  const outputStat = fs.statSync(outputPath);
  return outputStat.mtimeMs >= htmlStat.mtimeMs;
}

async function pngToWebp(pngBuffer, { resizeWidth } = {}) {
  let pipeline = sharp(pngBuffer);
  if (resizeWidth) {
    pipeline = pipeline.resize({ width: resizeWidth, withoutEnlargement: true });
  }
  return pipeline.webp({ quality: webpQuality }).toBuffer();
}

async function saveWebpFromScreenshot(screenshotBuffer, outputPath, options = {}) {
  const webpBuffer = await pngToWebp(screenshotBuffer, options);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, webpBuffer);
}

async function capturePage(page, url, { fullPage = false } = {}) {
  try {
    await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: pageTimeout,
    });
  } catch {
    await page.goto(url, {
      waitUntil: 'load',
      timeout: pageTimeout,
    });
  }
  await sleep(500);

  if (fullPage) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (height > maxPageHeight) {
      console.warn(`  ! Page height ${height}px exceeds max ${maxPageHeight}px — clipping capture`);
      return page.screenshot({
        clip: { x: 0, y: 0, width: viewport.width, height: maxPageHeight },
        type: 'png',
      });
    }
  }

  return page.screenshot({
    fullPage,
    type: 'png',
  });
}

export async function captureProjectPreviews(projectName, { force = false, browser, baseUrl, log = console.log } = {}) {
  const pages = listHtmlPages(projectName);
  if (pages.length === 0) {
    throw new Error(`No HTML pages found in ${projectName}`);
  }

  ensureOutputDirs();
  fs.mkdirSync(projectPreviewDir(projectName), { recursive: true });

  const thumbPage = getThumbnailPage(pages);
  const results = {
    project: projectName,
    captured: [],
    skipped: [],
    failed: [],
  };

  const ownBrowser = !browser;
  const activeBrowser = browser ?? (await chromium.launch({ headless: true }));
  const context = await activeBrowser.newContext({ viewport });
  const page = await context.newPage();

  try {
    for (const htmlFile of pages) {
      const htmlPath = path.join(workspaceRoot, projectName, htmlFile);
      const outputPath = pageWebpPath(projectName, htmlFile);
      const url = `${baseUrl}/${projectName}/${htmlFile}`;

      if (shouldSkipCapture(htmlPath, outputPath, force)) {
        results.skipped.push(htmlFile);
        log(`  - skip ${htmlFile} (unchanged)`);
        continue;
      }

      try {
        const screenshot = await capturePage(page, url, { fullPage: true });
        await saveWebpFromScreenshot(screenshot, outputPath);
        results.captured.push(htmlFile);
        log(`  ✓ ${htmlFile}`);
      } catch (error) {
        results.failed.push({ page: htmlFile, error: error.message });
        console.warn(`  ! failed ${htmlFile}: ${error.message}`);
      }
    }

    if (thumbPage) {
      const thumbHtmlPath = path.join(workspaceRoot, projectName, thumbPage);
      const thumbOutput = thumbnailWebpPath(projectName);
      const thumbUrl = `${baseUrl}/${projectName}/${thumbPage}`;

      if (!shouldSkipCapture(thumbHtmlPath, thumbOutput, force)) {
        try {
          const screenshot = await capturePage(page, thumbUrl, { fullPage: false });
          await saveWebpFromScreenshot(screenshot, thumbOutput, { resizeWidth: thumbnailWidth });
          log(`  ✓ thumbnail (${thumbPage} → _thumb.webp)`);
        } catch (error) {
          results.failed.push({ page: `_thumb (${thumbPage})`, error: error.message });
          console.warn(`  ! failed thumbnail: ${error.message}`);
        }
      } else {
        log(`  - skip thumbnail (unchanged)`);
      }
    }
  } finally {
    await context.close();
    if (ownBrowser) {
      await activeBrowser.close();
    }
  }

  return results;
}

export async function captureProjects(projects, options = {}) {
  const { parallel = 1, force = false, log = console.log } = options;
  const server = await startStaticServer();
  const allResults = [];

  try {
    if (parallel <= 1) {
      const browser = await chromium.launch({ headless: true });
      try {
        for (const project of projects) {
          log(`\n[preview] ${project}`);
          const result = await captureProjectPreviews(project, {
            force,
            browser,
            baseUrl: server.baseUrl,
            log,
          });
          allResults.push(result);
        }
      } finally {
        await browser.close();
      }
    } else {
      const queue = [...projects];
      const workers = Array.from({ length: Math.min(parallel, projects.length) }, async () => {
        const browser = await chromium.launch({ headless: true });
        try {
          while (queue.length > 0) {
            const project = queue.shift();
            if (!project) {
              break;
            }
            log(`\n[preview] ${project}`);
            const result = await captureProjectPreviews(project, {
              force,
              browser,
              baseUrl: server.baseUrl,
              log,
            });
            allResults.push(result);
          }
        } finally {
          await browser.close();
        }
      });
      await Promise.all(workers);
    }
  } finally {
    await server.close();
  }

  return allResults;
}
