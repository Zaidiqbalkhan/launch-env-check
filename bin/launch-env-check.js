#!/usr/bin/env node
"use strict";
/**
 * LaunchEnv Check — catch the config mistakes that make an app work
 * locally and break in production.
 *
 * Zero dependencies. Runs locally. Never prints secret values:
 * only variable NAMES, file paths and line numbers are reported.
 */
const fs = require("fs");
const path = require("path");

const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", ".nuxt", "out",
  "coverage", "vendor", "__pycache__", ".venv", "venv", ".cache",
]);
const CODE_EXT = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".php", ".rb",
  ".java", ".go", ".vue", ".svelte",
]);
const PLACEHOLDER = /^(changeme|change-me|your[-_].*|xxx+|todo|tbd|example|placeholder|replace[-_].*|<.*>)$/i;
const PUBLIC_PREFIX = /^(NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_)/;
const SECRET_WORD = /(SECRET|PASSWORD|PRIVATE|TOKEN|API_KEY)/;

// How each language reads an environment variable.
const PATTERNS = [
  /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /process\.env\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]/g,
  /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /Deno\.env\.get\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)/g,
  /os\.environ(?:\.get)?[\[(]\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g,
  /os\.getenv\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g,
  /getenv\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)/g,
  /ENV\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]/g,
  /System\.getenv\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)/g,
  /os\.Getenv\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)/g,
];

function parseEnvFile(file) {
  // Returns Map name -> { empty, placeholder }. Values are never stored
  // beyond these two booleans, so they can never leak into a report.
  const vars = new Map();
  if (!fs.existsSync(file)) return null;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    vars.set(m[1], {
      empty: value.length === 0,
      placeholder: PLACEHOLDER.test(value),
    });
  }
  return vars;
}

function walk(dir, root, files) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), root, files);
    } else if (CODE_EXT.has(path.extname(entry.name))) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

function scanCode(root) {
  const used = new Map(); // name -> ["src/app.js:12", ...]
  const localhost = [];
  for (const file of walk(root, root, [])) {
    const rel = path.relative(root, file);
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const pattern of PATTERNS) {
        pattern.lastIndex = 0;
        let m;
        while ((m = pattern.exec(line)) !== null) {
          if (!used.has(m[1])) used.set(m[1], []);
          used.get(m[1]).push(`${rel}:${i + 1}`);
        }
      }
      if (/https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(line) &&
          !/process\.env|import\.meta\.env|os\.environ|os\.getenv|getenv|ENV\[|System\.getenv/.test(line)) {
        localhost.push(`${rel}:${i + 1}`);
      }
    });
  }
  return { used, localhost };
}

function check(root, options = {}) {
  const exampleFile = options.example ||
    [".env.example", ".env.sample", ".env.template"]
      .map((n) => path.join(root, n)).find((f) => fs.existsSync(f));
  const envFile = options.env || path.join(root, ".env");
  const example = exampleFile ? parseEnvFile(exampleFile) : null;
  const env = parseEnvFile(envFile);
  const { used, localhost } = scanCode(root);

  const errors = [];
  const warnings = [];

  if (!example) {
    errors.push("No .env.example found. Teammates and your hosting panel have no list of required variables. Create one with every variable name (no real values).");
  }
  if (!env) {
    warnings.push("No .env file found here. That is fine in production if your host sets variables, but locally the app will run with missing config.");
  }

  for (const [name, places] of [...used.entries()].sort()) {
    if (example && !example.has(name)) {
      errors.push(`${name} is used in code (${places[0]}) but missing from .env.example — it will be forgotten on the next deploy.`);
    }
    if (env) {
      if (!env.has(name)) {
        errors.push(`${name} is used in code (${places[0]}) but missing from .env.`);
      } else if (env.get(name).empty) {
        errors.push(`${name} is set in .env but empty.`);
      } else if (env.get(name).placeholder) {
        warnings.push(`${name} still looks like a placeholder value in .env.`);
      }
    }
    if (PUBLIC_PREFIX.test(name) && SECRET_WORD.test(name)) {
      warnings.push(`${name} has a public/browser prefix but a secret-sounding name. Anything with that prefix is shipped to every visitor — move real secrets to the server.`);
    }
  }

  if (example) {
    for (const name of [...example.keys()].sort()) {
      if (!used.has(name)) {
        warnings.push(`${name} is in .env.example but never read in code. Remove it or check for a typo.`);
      }
    }
  }
  if (env && example) {
    for (const name of [...env.keys()].sort()) {
      if (!example.has(name)) {
        warnings.push(`${name} is in .env but not documented in .env.example.`);
      }
    }
  }

  // .env must never be committed.
  const gitignore = path.join(root, ".gitignore");
  if (env) {
    const ignored = fs.existsSync(gitignore) &&
      fs.readFileSync(gitignore, "utf8").split(/\r?\n/)
        .some((l) => [".env", ".env*", "*.env"].includes(l.trim()));
    if (!ignored) {
      errors.push(".env exists but is not listed in .gitignore — one `git add .` publishes your secrets.");
    }
  }

  for (const place of localhost) {
    warnings.push(`Hardcoded localhost address at ${place}. In production this points at the visitor's own machine — move it to an environment variable.`);
  }

  return {
    ok: errors.length === 0,
    variablesUsedInCode: [...used.keys()].sort(),
    errors,
    warnings,
  };
}

function main(argv) {
  const args = argv.slice(2);
  const json = args.includes("--json");
  const strict = args.includes("--strict");
  const positional = args.filter((a) => !a.startsWith("--"));
  const root = path.resolve(positional[0] || ".");
  if (!fs.existsSync(root)) {
    console.error(`Folder not found: ${root}`);
    process.exit(2);
  }
  const result = check(root);
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`LaunchEnv Check — ${root}`);
    console.log(`Variables read in code: ${result.variablesUsedInCode.length}` +
      (result.variablesUsedInCode.length ? ` (${result.variablesUsedInCode.join(", ")})` : ""));
    for (const e of result.errors) console.log(`  ERROR  ${e}`);
    for (const w of result.warnings) console.log(`  WARN   ${w}`);
    if (result.ok && result.warnings.length === 0) {
      console.log("  OK     Config looks launch-ready.");
    } else if (result.ok) {
      console.log(`  OK     No errors. ${result.warnings.length} warning(s) to review.`);
    } else {
      console.log(`  FAIL   ${result.errors.length} error(s), ${result.warnings.length} warning(s). Fix errors before deploying.`);
    }
  }
  process.exit(result.errors.length > 0 || (strict && result.warnings.length > 0) ? 1 : 0);
}

if (require.main === module) main(process.argv);
module.exports = { check, parseEnvFile };
