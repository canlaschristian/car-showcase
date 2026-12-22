# 18. Two kinds of share link, and build ids made by the browser

Date: 2026-12-22. Status: accepted.

## Context

A visitor who has put a car together wants to show it to somebody. Since milestone 7 the address holds the car, the view and one option of every group ([ADR 15](0015-the-address-decides-where-the-visitor-is.md)), so the address is a link already. It has two weak points. It is 175 to 194 characters long today, too long to read out or to type. And it says nothing about the price of that day: whoever opens it sees the prices of the day they open it.

The database can keep such a price, but it is not always there. It sleeps after 15 quiet minutes, needs about a minute to wake up, and each waking uses about 1% of the month's free amount ([section 2.9 of the plan](../../PLAN.md#29-hosting-and-delivery)). An answer can also get lost on the way: the build is in the database then, and the page does not know it.

## Decision

- **The long link is the address of the configurator**, `/cars/<slug>/configure?v=<view>&o=<codes>`. It holds the code of every option, defaults included, so that a new default does not change an old link. It needs neither the API nor the database, opens at once, and shows the prices of today.
- **The short link is a saved build**, `/b/7kq2m9xt`, 31 characters with the name of the site. SQL Server keeps the car, the view, each option with its price of that day, and the total. It keeps nothing about the visitor.
- **The page offers the short link, and the long one until then.** While the database wakes up, or when it cannot answer at all, the panel says so and shows the long link, which works at once. A short link that is opened at such a moment shows the hall first, and the car when the answer comes. The address then changes to the long link, because the visitor may change the car from there on.
- **The browser makes the id of a build**, with `crypto.randomUUID()`, and sends it as `PUT /api/v1/builds/<id>`. Every try sends the same id with the same build, also when the visitor has changed the car meanwhile. The API answers 201 the first time, 200 for a repeat, and 409 when the id belongs to another build. So a retry is always safe.
- **The server makes the share code**: 8 characters out of 31 that nobody mixes up, from the random numbers that are meant for secrets. That gives about 850 billion codes, and nobody can guess the next one from the last. A code that somebody types in capitals, or copies with the full stop of a sentence, opens too. The API never sends the id back, so a short link does not give it away.
- **The server works out the price.** The request holds no price, and one that somebody adds counts for nothing.
- **A saved build never changes.** Another option or another view is another build, with an id and a link of its own.
- **`BuildStore` saves**, because it holds the choices ([ADR 17](0017-signals-in-three-small-stores.md)). It remembers the id of every build of this visit, so the same build is never stored twice, however often the visitor presses *Save*. `BuildRepository` asks the API every 10 seconds until it has an answer, for up to 3 minutes.

## Alternatives

- **Only the long link.** It would need no table and no waiting. But it cannot keep the price of a day, and it grows with every group of options.
- **Only the short link.** Every shared car would then wait up to two minutes for the API and the database, and every visitor who opens one would wake them.
- **The server makes the id**, with `POST /api/v1/builds`. When the answer gets lost, the page cannot know whether the build was stored, and a second try stores it twice. A header with a key for each request, as payment services use it, solves that too, but needs a place to keep the keys. The id already is such a key.
- **The id in the link** instead of a share code. It has 36 characters, and nobody can read it to somebody else.
- **A code worked out from the build itself**, so that the same car always has the same link. But the price of the day belongs to the build, so the same car on another day has to be another build.

## Consequences

- **One build is one row**, also after a second click, a lost answer, or 8 equal requests at the same moment. Tests check all three: `BuildTests.cs` against SQL Server, `build-store.spec.ts`, and `e2e/saving.spec.ts` in the browser.
- **A later price changes no saved build**, because it holds its own. After a reload the address is the long link, so the page shows the prices of today again. The short link still shows those of its day.
- **An option code can never be used for something else** (rule 4 in `CLAUDE.md`), because links outside our control hold it. A long link with a code that the car does not have opens with the standard option of that group and says so.
- **An option or a view that a saved build uses cannot leave its car, and the car cannot be deleted.** The database refuses the changed seed files as a whole, and the deploy stops before anything changes. So going back to a version that lacks one of them needs [a way of its own](../runbook.md#go-back-to-an-earlier-version). A car can be taken down, because its row stays: its saved builds then say that it is no longer in the showroom.
- **Builds are never deleted.** One takes about 1.4 kB with its indexes, and one visitor can save ten a minute.
- **A short link needs 83 to 105 seconds while the database sleeps** ([numbers](../performance.md#waking-up)). The visitor sees the hall meanwhile, and the long link needs none of that.
- **When to think again:** when short links have to open at once, for which a copy of each build at Cloudflare could answer, when an option must leave a car that has saved builds, which needs a mark in the table instead of a deleted row, or when visitors want to see, rename or delete their builds, which needs accounts.
