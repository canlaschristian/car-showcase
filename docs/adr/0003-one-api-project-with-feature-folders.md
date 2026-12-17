# 3. One API project with a folder per feature

Date: 2026-12-17. Status: accepted.

## Context

The API will have seven small endpoints and one developer. Many .NET templates start with four projects (domain, application, infrastructure, web) to keep business rules away from the database and the web framework. Here the only real business rules are the price of a build and what makes a build valid.

## Decision

One project, `Showroom.Api`, with a folder per feature: `Catalogue/`, `Builds/`, `Credits/`, `Pricing/`, `Data/` and `Status/`. The rules about prices live in `Pricing/`, and that folder uses neither EF Core nor web types. A test checks this from milestone 2 on.

## Alternatives

- **Four layered projects.** The compiler would guard the borders, but almost every change would touch all four projects, for seven endpoints.
- **No borders at all.** Less to think about, but prices are also calculated in the browser, so their rules must stay easy to find and easy to test alone.

## Consequences

- Everything about one feature sits in one folder, and a feature can be deleted by deleting it.
- Inside the project only a test and a review guard the borders, not the compiler.
- `Pricing/` depends on nothing, so it can become a project of its own in a few minutes.
- Think again when a second program needs the same rules.
