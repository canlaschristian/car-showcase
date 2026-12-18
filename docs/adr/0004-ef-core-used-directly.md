# 4. EF Core used directly

Date: 2026-12-17. Status: accepted.

## Context

Many .NET projects put three layers between an endpoint and the database: a repository class per table, [MediatR](https://www.jimmybogard.com/automapper-and-mediatr-commercial-editions-launch-today/) to send each call to a handler, and AutoMapper to copy rows into the types that the API returns. This API has seven small endpoints and one database. Its tests run against a real SQL Server.

## Decision

- An endpoint uses `ShowroomDb` directly. A `DbSet` already is a repository, and `SaveChanges` already is the unit of work.
- A query loads only the rows that the answer needs, and plain C# next to the endpoint builds the answer from them.
- The mapping to tables stands in one place, `ShowroomDb.cs`, in the order of [Appendix A of the plan](../../PLAN.md#appendix-a-tested-database-schema), so the two can be compared.

## Alternatives

- **A repository layer.** It would make it easy to swap the database for a fake in tests. But a fake accepts an option in the wrong group, and SQL Server does not, so the tests use SQL Server. The layer would also hide what EF Core is good at: one query that fetches just what an answer needs.
- **MediatR.** Useful when many handlers share steps such as logging or checks. With seven endpoints, ASP.NET Core's own filters are enough. It also needs a commercial licence above a certain company size since July 2025.
- **AutoMapper.** A renamed property would fail while the program runs, not while it compiles. Same licence.

## Consequences

- To see what an endpoint does, one file is enough.
- The tests need a SQL Server: the installed one on a developer's machine, a container in CI.
- A change to a table can touch an endpoint. The compiler shows where.
- Think again when two endpoints need the same complicated query.
