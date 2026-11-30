# subchecker
Check availability for certain subs on youtube

## Local development

Install dependencies once in each project, then start both development servers
from the repository root:

```powershell
npm install
npm install --prefix subchecker-backend
npm install --prefix subchecker-web-app
npm run dev
```

This starts the backend and frontend together. Press `Ctrl+C` to stop both.
You can also start only one with `npm run dev:backend` or
`npm run dev:frontend`.

## Tests

Run the backend and frontend test suites together from the repository root:

```powershell
npm test
```

The frontend tests run in headless Chromium using Vitest Browser Mode. Install
the browser once after installing frontend dependencies:

```powershell
npm --prefix subchecker-web-app exec -- playwright install chromium
```

Before starting the backend for the first time, configure its `.env` and
initialize the database as described in [subchecker-backend/README.md](./subchecker-backend/README.md):

```powershell
docker compose --env-file subchecker-backend/.env --file subchecker-backend/docker-compose.yml up -d db
npm --prefix subchecker-backend run db:push
```

The commands above are run from the repository root. Alternatively, start
PostgreSQL and the backend from `subchecker-backend`:

```powershell
Copy-Item .env.example .env
# Fill in the database and ntfy values in .env.
docker compose up -d db
npm install
npm run db:push
npm run dev
```

In a second terminal, start the frontend from `subchecker-web-app`:

```powershell
npm install
npm run dev
```

The Vite development server proxies `/links` and `/health` to the local backend.

## Commit messages

Follow the [commit message convention](./COMMIT_CONVENTION.md). VS Code
applies it to Copilot-generated commit messages as well.

## Dependency updates

GitHub Dependabot checks the root tooling, backend, and frontend npm dependencies
weekly. It groups minor and patch updates into pull requests per project; major
updates are proposed separately so they can be reviewed and tested individually.
Where available, Dependabot pull requests include links to release notes and
changelogs.

Peer requirements on packages declared directly in the root, backend, and
frontend manifests are listed in
[PEER_DEPENDENCIES.md](./PEER_DEPENDENCIES.md), grouped by the direct dependency
tree that introduces them. The report includes paths for transitive requirements.
Regenerate it from the repository root after changing dependencies or lockfiles:

```powershell
npm run deps:peers
```

## OpenAPI types

The backend API contract is defined in `subchecker-backend/openapi.yaml`.
OpenAPI describes the API data shapes in a language-neutral format.
The frontend generates TypeScript types from this contract with Node.js.
Type generation does not verify that the backend implementation matches it.

After changing an API request or response, update the contract and regenerate
the frontend types from the repository root:

```powershell
npm --prefix subchecker-web-app run openapi:types
```

The generated types are in `subchecker-web-app/src/api/generated/openapi.d.ts`.
`subchecker-web-app/src/types/types.ts` reuses the generated `Link` type.

## Raspberry Pi deployment

The Pi deployment builds ARM64 images on the Raspberry Pi through Ansible. The
production frontend is served by Nginx, which proxies the API to the backend;
PostgreSQL data is stored in a persistent Docker volume. The backend and
database are not published directly to the network.

Configure the encrypted Ansible vault as described in the `homelab` README,
then deploy from the `homelab` directory:

```bash
ansible-galaxy collection install -r ./ansible-pi-docker/requirements.yml
ansible-playbook ./ansible-pi-docker/site.yml
```

The app will be available at `http://<raspberry-pi-address>:5173` (or the
configured `subchecker_host_port`). The Ansible role updates the checkout,
rebuilds the images, waits for PostgreSQL, applies the Drizzle schema, and
recreates the containers.

## Local PostgreSQL backups

The local backup scripts create a PostgreSQL custom-format dump on the Pi,
transfer it over SSH, and store it in a Restic repository under the local
backup root configured in `.env` (in its `restic` subdirectory). Temporary
dumps are removed after a successful backup. Failed dumps are kept in the
`staging` subdirectory for investigation. The dedicated SSH key is restricted
on the Pi to run only the database dump command.

The job keeps 7 daily, 4 weekly, and 12 monthly snapshots. It runs daily at
03:00 local time and at Windows logon, so a run missed while the PC is off is
retried when you next sign in. It runs at most once per calendar day. The Pi
must be reachable for the dump to succeed.

On Windows, install Restic and initialize the local repository from the
repository root in PowerShell 7.4 or later. PowerShell 7.4+ is required to
preserve the binary PostgreSQL dump when redirecting SSH output:

```powershell
Copy-Item .\.env.example .\.env
notepad .\.env
winget install --id restic.restic --exact
pwsh -File .\scripts\backup\register-subchecker-backup-key.ps1
pwsh -File .\scripts\backup\initialize-subchecker-backup.ps1
pwsh -File .\scripts\backup\backup-subchecker.ps1
pwsh -File .\scripts\backup\test-subchecker-restore.ps1
pwsh -File .\scripts\backup\register-subchecker-backup-task.ps1
```

Set `SUBCHECKER_SSH_TARGET`, `SUBCHECKER_SSH_KEY_PATH`, and
`SUBCHECKER_BACKUP_ROOT` in `.env` to your Pi's SSH target, dedicated private
key path, and the local directory where the Restic repository should live. The
example key path expands `%USERPROFILE%` to the current Windows profile.
The `.env` file is ignored by Git; commit `.env.example` only, and replace its
example values in your local copy. Initialization copies these settings into
the local configuration under `%LOCALAPPDATA%\SubcheckerBackup` for scheduled
runs. The setup scripts load `scripts\backup\Read-SubcheckerBackupEnv.ps1`
automatically; do not run the helper directly. To change the backup root after
initialization, migrate the existing Restic repository first.

The SSH-key registration prompts once for the Pi password, replaces the
backup-key entry with a command-restricted key, and verifies that the Pi can
produce a PostgreSQL dump. The key cannot open a shell or use SSH forwarding.

Initialization prompts for a Restic password and stores a DPAPI-protected
copy under `%LOCALAPPDATA%\SubcheckerBackup`. DPAPI ties that copy to the
current Windows account; save the password separately in a password manager
so the repository can be recovered on another machine. The setup generates a
dedicated ntfy topic in the local configuration file; subscribe to that topic
in the ntfy app to receive backup results.

The first backup command creates the initial snapshot. Run a real restore test
after it succeeds and periodically afterward:

```powershell
pwsh -File .\scripts\backup\test-subchecker-restore.ps1
```

The scheduled task runs at most once per calendar day. To request an additional
manual snapshot on a day with an earlier successful run, use
`pwsh -File .\scripts\backup\backup-subchecker.ps1 -Force`.

The test extracts the latest dump, loads it into an isolated PostgreSQL 16
Docker container without publishing a network port, and verifies the restored
`links` table. Run it periodically as well. Google Drive is not configured in
this local-only phase.
