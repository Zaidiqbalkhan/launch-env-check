# LaunchEnv Check

**Your app works locally. Then you deploy it — and it breaks.**
The cause is usually not your code. It is configuration: a variable that only exists on your laptop, a hardcoded `localhost` address, a placeholder key, or a `.env` file one `git add .` away from being published.

LaunchEnv Check scans your project before you deploy and reports those mistakes in seconds. It runs entirely on your machine, has **zero dependencies**, and **never prints secret values** — only variable names, file paths and line numbers.

## What it catches

| Check | Level |
| --- | --- |
| Variable read in code but missing from `.env.example` | Error |
| Variable read in code but missing or empty in `.env` | Error |
| No `.env.example` at all | Error |
| `.env` exists but is not in `.gitignore` | Error |
| Placeholder value still in `.env` (`changeme`, `your_...`, …) | Warning |
| Hardcoded `localhost` / `127.0.0.1` address in code | Warning |
| Public-prefixed secret (`NEXT_PUBLIC_…SECRET`, `VITE_…TOKEN`) shipped to browsers | Warning |
| Variable documented but never read (typo?), or in `.env` but undocumented | Warning |

It understands how JavaScript/TypeScript (`process.env`, `import.meta.env`, `Deno.env.get`), Python (`os.environ`, `os.getenv`), PHP (`getenv`), Ruby (`ENV[...]`), Java and Go read environment variables. `node_modules`, build output and virtualenv folders are skipped.

## Run it (one command)

Requires Node.js 18+. No install, no account, no API key:

```bash
git clone https://github.com/Zaidiqbalkhan/launch-env-check.git
node launch-env-check/bin/launch-env-check.js /path/to/your-project
```

Or from inside your project folder:

```bash
node /path/to/launch-env-check/bin/launch-env-check.js .
node /path/to/launch-env-check/bin/launch-env-check.js . --json     # machine-readable report
node /path/to/launch-env-check/bin/launch-env-check.js . --strict   # warnings also fail (CI)
```

Exit code is `1` when errors are found, so it drops straight into a CI step or a pre-deploy script.

## Example

A project with three classic launch mistakes:

```text
LaunchEnv Check — /tmp/broken-app
Variables read in code: 2 (DATABASE_URL, STRIPE_SECRET_KEY)
  ERROR  DATABASE_URL is used in code (src/app.js:2) but missing from .env.example — it will be forgotten on the next deploy.
  ERROR  DATABASE_URL is used in code (src/app.js:2) but missing from .env.
  ERROR  .env exists but is not listed in .gitignore — one `git add .` publishes your secrets.
  WARN   STRIPE_SECRET_KEY still looks like a placeholder value in .env.
  WARN   Hardcoded localhost address at src/app.js:3. In production this points at the visitor's own machine — move it to an environment variable.
  FAIL   3 error(s), 2 warning(s). Fix errors before deploying.
```

Fix the list, run it again, deploy with confidence. A clean sample app is in [`examples/sample-app`](examples/sample-app).

## Honest limits

- It reads variable **names** from code with pattern matching; a variable name built dynamically at runtime (string concatenation) will not be seen.
- It checks your local files. It cannot see what is set in your hosting panel (Vercel, Railway, Render…) — use the `.env.example` list it validates to fill that panel in.
- It is a launch checklist, not a secret scanner for git history. If a real secret was ever committed, rotate it.

## Tests

```bash
npm test   # 19 checks: clean app, broken app, Python patterns, placeholder,
           # public-secret warning, --json, --strict, and proof that
           # secret values never appear in any output
```

## License

MIT — free to use with credit. See [LICENSE](LICENSE).

---

Built by [Zaid Iqbal Khan](https://github.com/Zaidiqbalkhan) — I build any type of website & web app, in any technology you need, for clients worldwide.
Portfolio: https://zaidiqbalkhan.netlify.app/ · LinkedIn: https://www.linkedin.com/in/zaid-iqbal-khan/

⭐ Star this repo if it saves you one broken deploy.
