import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import archiver from 'archiver';
import {
  ensureOutputDirs,
  isZipExcluded,
  metadataDir,
  workspaceRoot,
  zipOutputPath,
} from './config.mjs';
import { extractMetadata } from './metadata.mjs';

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
  fs.mkdirSync(metadataDir, { recursive: true });
  const outputPath = zipOutputPath(projectName);
  const files = walkProjectFiles(projectDir, projectName);

  const metadata = extractMetadata(projectName);
  const metadataContent = JSON.stringify(metadata, null, 2);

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

    archive.append(metadataContent, { name: `${projectName}/_metadata.json` });

    archive.finalize();
  });

  const metadataFilePath = path.join(metadataDir, `${projectName}.json`);
  fs.writeFileSync(metadataFilePath, metadataContent);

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
    metadata,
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
