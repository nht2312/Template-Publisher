import fs from 'fs';
import path from 'path';
import { workspaceRoot } from './config.mjs';

function folderToProductName(folder) {
  return folder
    .split(/[_-]/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ') + ' Template HTML';
}

function extractTitle(html) {
  const match = html.match(/<title>([^<]*)<\/title>/i);
  if (!match) return '';
  const title = match[1].trim();
  const pipeIndex = title.indexOf('|');
  if (pipeIndex !== -1) {
    return title.slice(0, pipeIndex).trim();
  }
  return title;
}

function extractKeywords(html) {
  const match = html.match(/<meta[^>]*name=["']keywords["'][^>]*content=["']([\s\S]*?)["'][^>]*\/?>/i);
  if (!match) return '';
  return match[1].replace(/\s+/g, ' ').trim();
}

export function extractMetadata(projectName) {
  const indexPath = path.join(workspaceRoot, projectName, 'index.html');
  if (!fs.existsSync(indexPath)) {
    return {
      product_name: folderToProductName(projectName),
      short_description: '',
      keywords: '',
      folder_name: projectName,
    };
  }

  const html = fs.readFileSync(indexPath, 'utf-8');

  return {
    product_name: folderToProductName(projectName),
    short_description: extractTitle(html),
    keywords: extractKeywords(html),
    folder_name: projectName,
  };
}
