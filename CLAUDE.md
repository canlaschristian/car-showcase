# Longhall

A 3D car showroom in the browser: Angular and Three.js in front, ASP.NET Core and SQL Server behind. [PLAN.md](PLAN.md) is the agreed plan. Before you change anything, read there "How to use this plan", sections 1 to 4 and the current milestone.

## Rules for every milestone

1. `main` can always be deployed, and every milestone ends with a tag you can go back to.
2. Angular code never imports Three.js, and engine code never imports Angular. They share one file, `contract.ts`.
3. Whatever a visitor can choose is a row in the database, not a case in the code.
4. Option codes are permanent, because share links contain them.
5. A file under `/models/` is never changed in place. A new version gets a new folder, and the old one stays for one more release.
6. No model enters the project without an entry in `assets/SOURCES.md` and a row in `AssetCredits`.
7. Every visual effect stays inside the [performance budget](PLAN.md#36-performance-budget). Measure before and after.
8. Everything here is about cars: features, sample data, test data and examples.
9. No secrets and no personal data in the repository, the logs or the saved builds.

## Good to know

- **Versions** are fixed in `global.json` (.NET SDK), `.nvmrc` (Node.js) and the lock files. The reasons are in [section 2.1 of the plan](PLAN.md#21-the-whole-system).
- **Decisions** are in `docs/adr/`, one short file each. A new one starts from `docs/adr/template.md`.
- **Commits** use the GitHub noreply address of their author, because the history is public. Check `git config user.email` before the first commit in a new clone.
