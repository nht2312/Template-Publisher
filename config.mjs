import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const toolRoot = __dirname;
export const workspaceRoot = path.resolve(toolRoot, '..');
export const outputRoot = path.join(toolRoot, '_output');
export const previewsDir = path.join(outputRoot, 'previews');
export const zipsDir = path.join(outputRoot, 'zips');
export const metadataDir = path.join(outputRoot, 'metadata');
export const playwrightBrowsersPath = path.join(toolRoot, '.playwright-browsers');

// Keep Playwright browsers inside template-publisher/ for consistent installs.
process.env.PLAYWRIGHT_BROWSERS_PATH = playwrightBrowsersPath;

export const viewport = { width: 1920, height: 1080 };
export const thumbnailWidth = 800;
export const webpQuality = 82;
export const pageTimeout = 15000;
export const maxPageHeight = 20000;
export const defaultParallel = 1;

export const skipDirs = new Set([
  'template-publisher',
  '.history',
  'node_modules',
  '.git',
  '_output',
  '__MACOSX',
]);

export const zipExcludeNames = new Set([
  '.DS_Store',
  '.history',
  '__MACOSX',
  '_output',
  'node_modules',
]);

export function isZipExcluded(relativePath) {
  const parts = relativePath.split(path.sep);
  if (parts.some((part) => zipExcludeNames.has(part))) {
    return true;
  }
  if (relativePath.endsWith('.zip')) {
    return true;
  }
  return false;
}

export function listProjects(only = null) {
  const filter = only ? new Set(only.map((name) => name.trim()).filter(Boolean)) : null;

  const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true });
  const projects = entries
    .filter((entry) => entry.isDirectory() && !skipDirs.has(entry.name) && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => !filter || filter.has(name))
    .sort();

  return projects;
}

export function listHtmlPages(projectName) {
  const projectDir = path.join(workspaceRoot, projectName);
  if (!fs.existsSync(projectDir)) {
    throw new Error(`Project not found: ${projectName}`);
  }

  return fs
    .readdirSync(projectDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => entry.name)
    .sort();
}

export function getThumbnailPage(pages) {
  if (pages.includes('index.html')) {
    return 'index.html';
  }
  return pages[0] ?? null;
}

export function ensureOutputDirs() {
  fs.mkdirSync(previewsDir, { recursive: true });
  fs.mkdirSync(zipsDir, { recursive: true });
}

export function projectPreviewDir(projectName) {
  return path.join(previewsDir, projectName);
}

export function pageWebpPath(projectName, htmlFile) {
  const baseName = path.basename(htmlFile, '.html');
  return path.join(projectPreviewDir(projectName), `${baseName}.webp`);
}

export function thumbnailWebpPath(projectName) {
  return path.join(projectPreviewDir(projectName), '_thumb.webp');
}

export function zipOutputPath(projectName) {
  return path.join(zipsDir, `${projectName}.zip`);
}
