#!/usr/bin/env node

import './config.mjs';
import { captureProjects } from './screenshot.mjs';
import { zipProjects } from './zip-project.mjs';
import { defaultParallel, listProjects } from './config.mjs';

function printHelp() {
  console.log(`
Template Publisher

Usage:
  node publish.mjs preview [project] [--all] [--only a,b] [--force] [--parallel N]
  node publish.mjs zip [project] [--all] [--only a,b] [--in-place]
  node publish.mjs publish [project] [--all] [--only a,b] [--skip-screenshots] [--force] [--parallel N] [--in-place]

Examples:
  npm run preview -- charm
  npm run preview:all
  npm run zip -- couture
  npm run publish -- craze_posh
  npm run publish -- --only charm,couture
  npm run publish -- --skip-screenshots --all
`);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {
    all: false,
    only: null,
    force: false,
    skipScreenshots: false,
    inPlace: false,
    parallel: defaultParallel,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      flags.help = true;
      continue;
    }
    if (arg === '--all') {
      flags.all = true;
      continue;
    }
    if (arg === '--force') {
      flags.force = true;
      continue;
    }
    if (arg === '--skip-screenshots') {
      flags.skipScreenshots = true;
      continue;
    }
    if (arg === '--in-place') {
      flags.inPlace = true;
      continue;
    }
    if (arg === '--only') {
      flags.only = (argv[i + 1] ?? '').split(',').map((item) => item.trim()).filter(Boolean);
      i += 1;
      continue;
    }
    if (arg === '--parallel') {
      flags.parallel = Math.max(1, Number.parseInt(argv[i + 1] ?? '1', 10) || 1);
      i += 1;
      continue;
    }
    if (arg.startsWith('--')) {
      throw new Error(`Unknown flag: ${arg}`);
    }

    positional.push(arg);
  }

  return { positional, flags };
}

function resolveProjects(positional, flags) {
  if (flags.only?.length) {
    return listProjects(flags.only);
  }

  const projectArg = positional[1];
  if (projectArg && projectArg !== '--all') {
    const projects = listProjects([projectArg]);
    if (projects.length === 0) {
      throw new Error(`Project not found: ${projectArg}`);
    }
    return projects;
  }

  if (flags.all || !projectArg) {
    const projects = listProjects();
    if (projects.length === 0) {
      throw new Error('No projects found in workspace');
    }
    return projects;
  }

  return listProjects([projectArg]);
}

function printPreviewSummary(results) {
  let captured = 0;
  let skipped = 0;
  let failed = 0;

  for (const result of results) {
    captured += result.captured.length;
    skipped += result.skipped.length;
    failed += result.failed.length;
  }

  console.log('\nPreview summary');
  console.log(`  projects: ${results.length}`);
  console.log(`  captured: ${captured}`);
  console.log(`  skipped:  ${skipped}`);
  console.log(`  failed:   ${failed}`);

  if (failed > 0) {
    for (const result of results) {
      for (const item of result.failed) {
        console.log(`  ! ${result.project}/${item.page}: ${item.error}`);
      }
    }
  }
}

function printZipSummary(results) {
  console.log('\nZip summary');
  console.log(`  projects: ${results.length}`);
  for (const result of results) {
    const m = result.metadata;
    console.log(`  ${result.project}: ${result.fileCount} files`);
    console.log(`    name: ${m.product_name}`);
    console.log(`    desc: ${m.short_description}`);
    console.log(`    keywords: ${m.keywords}`);
  }
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const command = positional[0];

  if (flags.help || !command) {
    printHelp();
    process.exit(flags.help ? 0 : 1);
  }

  const projects = resolveProjects(positional, flags);
  console.log(`Projects (${projects.length}): ${projects.join(', ')}`);

  if (command === 'preview') {
    const results = await captureProjects(projects, {
      force: flags.force,
      parallel: flags.parallel,
    });
    printPreviewSummary(results);
    return;
  }

  if (command === 'zip') {
    const results = await zipProjects(projects, { inPlace: flags.inPlace });
    printZipSummary(results);
    return;
  }

  if (command === 'publish') {
    let previewResults = [];
    if (!flags.skipScreenshots) {
      previewResults = await captureProjects(projects, {
        force: flags.force,
        parallel: flags.parallel,
      });
      printPreviewSummary(previewResults);
    }

    const zipResults = await zipProjects(projects, { inPlace: flags.inPlace });
    printZipSummary(zipResults);

    const failedCount = previewResults.reduce((sum, item) => sum + item.failed.length, 0);
    if (failedCount > 0) {
      process.exitCode = 1;
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`\nError: ${error.message}`);
  process.exit(1);
});
