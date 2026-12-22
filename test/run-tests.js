"use strict";
/* Sample-case tests: build throwaway fixture apps and run the checker
   exactly as a fresh user would. Run: npm test */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const BIN = path.join(__dirname, "..", "bin", "launch-env-check.js");
let passed = 0, failed = 0;

function fixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "launch-env-"));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}
function run(dir, extra = []) {
  try {
    const out = execFileSync("node", [BIN, dir, ...extra], { encoding: "utf8" });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: (e.stdout || "") + (e.stderr || "") };
  }
}
function expect(name, condition, detail = "") {
  if (condition) { passed++; console.log(`  PASS ${name}`); }
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}

// 1. Clean app passes.
let dir = fixture({
  "src/app.js": "const url = process.env.DATABASE_URL;\nconst key = import.meta.env.VITE_PUBLIC_NAME;\n",
  ".env.example": "DATABASE_URL=\nVITE_PUBLIC_NAME=\n",
  ".env": "DATABASE_URL=postgres://real-host/db\nVITE_PUBLIC_NAME=Demo\n",
  ".gitignore": "node_modules\n.env\n",
});
let r = run(dir);
expect("clean app exits 0", r.code === 0, r.out);
expect("clean app reports OK", /OK/.test(r.out), r.out);
expect("secret value never printed", !r.out.includes("postgres://real-host"), r.out);

// 2. Broken app: missing var, undocumented, localhost, .env not ignored.
dir = fixture({
  "src/app.js": "const a = process.env.API_KEY;\nconst b = process.env.MISSING_ONE;\nfetch('http://localhost:3000/api');\n",
  ".env.example": "API_KEY=\nUNUSED_VAR=\n",
  ".env": "API_KEY=fake-test-value-123\nEXTRA_UNDOCUMENTED=1\n",
  ".gitignore": "node_modules\n",
});
r = run(dir);
expect("broken app exits 1", r.code === 1, r.out);
expect("flags var missing from .env.example", r.out.includes("MISSING_ONE"), r.out);
expect("flags hardcoded localhost", /localhost/.test(r.out), r.out);
expect("flags .env not in .gitignore", /gitignore/.test(r.out), r.out);
expect("flags unused example var", r.out.includes("UNUSED_VAR"), r.out);
expect("flags undocumented .env var", r.out.includes("EXTRA_UNDOCUMENTED"), r.out);
expect("secret value never printed (broken)", !r.out.includes("fake-test-value-123"), r.out);

// 3. Placeholder + public secret + Python patterns.
dir = fixture({
  "main.py": "import os\nkey = os.environ['STRIPE_SECRET_KEY']\nname = os.getenv('APP_NAME')\n",
  "web.js": "const s = process.env.NEXT_PUBLIC_SECRET_TOKEN;\n",
  ".env.example": "STRIPE_SECRET_KEY=\nAPP_NAME=\nNEXT_PUBLIC_SECRET_TOKEN=\n",
  ".env": "STRIPE_SECRET_KEY=changeme\nAPP_NAME=Demo\nNEXT_PUBLIC_SECRET_TOKEN=abc123\n",
  ".gitignore": ".env\n",
});
r = run(dir);
expect("python os.environ detected", r.out.includes("STRIPE_SECRET_KEY"), r.out);
expect("placeholder value warned", /placeholder/.test(r.out), r.out);
expect("public-prefixed secret warned", /NEXT_PUBLIC_SECRET_TOKEN/.test(r.out), r.out);
expect("warnings alone still exit 0", r.code === 0, r.out);
r = run(dir, ["--strict"]);
expect("--strict makes warnings fail", r.code === 1, r.out);

// 4. JSON output is valid and leak-free.
r = run(dir, ["--json"]);
let parsed = null;
try { parsed = JSON.parse(r.out); } catch (_) {}
expect("--json parses", !!parsed && Array.isArray(parsed.errors), r.out);
expect("--json never contains values", !r.out.includes("abc123"), r.out);

// 5. Missing .env.example is an error; empty value is an error.
dir = fixture({
  "app.js": "const x = process.env.ONLY_VAR;\n",
  ".env": "ONLY_VAR=\n",
  ".gitignore": ".env\n",
});
r = run(dir);
expect("missing .env.example is an error", r.code === 1 && /\.env\.example/.test(r.out), r.out);
expect("empty value is an error", /empty/.test(r.out), r.out);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
