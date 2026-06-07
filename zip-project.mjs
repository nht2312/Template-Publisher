import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import archiver from 'archiver';
import {
  ensureOutputDirs,
  isZipExcluded,
  workspaceRoot,
  zipOutputPath,
} from './config.mjs';

function walkProjectFiles(projectDir, projectName, files = []) {
  const entries = fs.readdirSync(projectDir, { withFileTypes: true });

  for (const entry of entries) {
    const absolutePath = path.join(projectDir, entry.name);
    const relativePath = path.join(projectName, entry.name);

    if (isZipExcluded(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      walkProjectFiles(absolutePath, path.join(projectName, entry.name), files);
      continue;
    }

    if (entry.isFile()) {
      files.push({ absolutePath, archivePath: relativePath.split(path.sep).join('/') });
    }
  }

  return files;
}

export async function zipProject(projectName, { inPlace = false, log = console.log } = {}) {
  const projectDir = path.join(workspaceRoot, projectName);
  if (!fs.existsSync(projectDir)) {
    throw new Error(`Project not found: ${projectName}`);
  }

  ensureOutputDirs();
  const outputPath = zipOutputPath(projectName);
  const files = walkProjectFiles(projectDir, projectName);

  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outputPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', resolve);
    archive.on('error', reject);
    output.on('error', reject);

    archive.pipe(output);

    for (const file of files) {
      archive.file(file.absolutePath, { name: file.archivePath });
    }

    archive.finalize();
  });

  if (inPlace) {
    const rootZipPath = path.join(workspaceRoot, `${projectName}.zip`);
    fs.copyFileSync(outputPath, rootZipPath);
    log(`  ✓ ${projectName}.zip → template-publisher/_output/zips/ (+ copied to workspace root)`);
  } else {
    log(`  ✓ ${projectName}.zip → template-publisher/_output/zips/`);
  }

  return {
    project: projectName,
    outputPath,
    fileCount: files.length,
  };
}

export async function zipProjects(projects, options = {}) {
  const results = [];
  for (const project of projects) {
    options.log?.(`\n[zip] ${project}`);
    results.push(await zipProject(project, options));
  }
  return results;
}
