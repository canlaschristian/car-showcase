# 1. Cloudflare for files, Azure for the API and the database

Date: 2026-12-17. Status: accepted.

## Context

Most of what this site sends is large files: up to 26 MB for a visitor who looks at every car. Next to them there is a small .NET API with SQL Server, which only a visitor who configures a car needs. Nobody pays for this project, so it has to run at $0 a month.

## Decision

- A Cloudflare Worker serves the app, the models and the catalogue file. [Static files are free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) there.
- The API runs in Azure Container Apps and the data sits in Azure SQL Database, both within their free monthly amounts.
- The browser knows one address only. The Worker passes `/api/*` on to Azure, so no cross-origin rules (CORS) are needed.

## Alternatives

- **Everything on Azure.** One sign-in and one place to look. But Azure charges for outgoing data above a free amount, and large files are what this site sends most.
- **The browser calls Azure directly.** No Worker code, but cross-origin rules and a second public address to protect.
- **One paid server for everything.** [MonsterASP.NET](https://www.monsterasp.net/Pricing/) runs .NET 10 with SQL Server for $23.40 in the first year and never sleeps. This is plan B.

## Consequences

- Visitors get the files from a Cloudflare location near them.
- There are two providers to sign in to, to deploy to and to roll back.
- The API and the database fall asleep when nobody uses them. The first call takes about 20 seconds and waking the database up to a minute, so the page has to say what it is waiting for.
- The API also has an address of its own at Azure. It answers only calls that carry a secret known to the Worker.
- Think again when the free database stops before the end of a month.
