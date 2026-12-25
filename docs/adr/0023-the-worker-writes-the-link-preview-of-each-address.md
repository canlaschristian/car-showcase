# 23. The Worker writes the link preview of each address

Date: 2026-12-25. Status: accepted. It changes what [ADR 2](0002-no-server-side-rendering.md) said about link previews.

## Context

A chat or a social network shows a title, a sentence and a picture for a link. Its program reads them from the page and runs no JavaScript. Every address of the app gets the same `index.html`, so whoever sent a friend their Porsche in Lagoon blue sent a picture of the hall, and the friend did not see that the link leads to a car.

Three limits hold for every way to change that:

- **The database sleeps**, and each waking uses about 1% of the month's free amount. The address of the configurator holds the car and its options, but a short link holds only a code, and only the database knows the car behind it ([ADR 18](0018-two-kinds-of-share-link-and-build-ids-made-by-the-browser.md)).
- **A chat keeps its copy for weeks.** What it shows has to stay true for as long.
- **Whatever stands on this domain counts as ours**, and anybody can make up an address.

## Decision

The Worker answers for every address inside the app already. On the way it changes six tags in the head of `index.html` (`web/worker/preview.ts`): the name of the tab, the title, the sentence, and the picture with its words. The rest of the page stays as the build made it, but for the still picture of a car, which came a day later ([ADR 24](0024-a-still-picture-until-the-3d-picture-is-complete.md)).

| Address | What a chat shows |
|---|---|
| `/cars/<slug>` and `/cars/<slug>/configure` | The name of the car, the first sentence of its story, and the car in its standard paint |
| The same with `?o=…`, when it names a paint of this car | "Porsche 911 Turbo in Lagoon blue", and the car in this paint |
| `/b/<code>` | "Somebody made a car for you", and the hall |
| `/about`, `/about/rows` and `/credits` | Their own title and sentence, and the hall |
| Everything else, also a car or a paint that is not there | What `index.html` says for the whole site |

- **The words come from the catalogue file** that is online with this Worker. It reads the file once and keeps it for as long as it runs. A new car or a new paint needs no line here, only its picture, and a test asks for that. When the file does not come, the page comes all the same, with the words of the whole site.
- **No word of the address gets into the page.** It is compared with the catalogue, and nothing more. So nobody can make this domain say something.
- **No price**, because tomorrow it could be another one.
- **The tab has the name that the app gives it** a moment later, so it does not change when the program starts.

## Alternatives

- **Pages drawn on a server** ([ADR 2](0002-no-server-side-rendering.md)). All code would have to run in two places to fill six tags, and the canvas would still be empty.
- **A file for each page, made by the build.** Cloudflare would send it without the Worker. But the paint stands behind the question mark of the address, and files do not know that part.
- **A picture taken in the visitor's browser** when they save or share, with every option that they chose. Then anybody could put any picture on this domain. The API cannot take one itself, because it has no browser and no graphics card.
- **Ask the API for the car of a short link.** Every chat that a short link passes through would wake the database, also when nobody opens it.
- **`HTMLRewriter`**, Cloudflare's own tool for changing a page on its way. It exists only in the Worker, so the tests that run in Node.js could not check the result. The page has 7 kB, and looking for its tags is enough.

## Consequences

- **A shared car shows itself**, in its paint. The other options are neither seen nor named.
- **No call more than before.** An answer of the Worker took 7.0 ms in place of 6.8 ms on this computer, and its own part of that is below 0.1 ms, or 1 ms for the longest address that Cloudflare lets through. The first answer for a car reads the catalogue, which took 2 ms.
- **The answer has no `ETag` any more**, because that names the file as it was built. Nothing is lost: the Worker always sent the whole page, 3 kB, also to a browser that had it.
- **A new look of the hall, a car or a paint needs all pictures again**, in a new version (`CLAUDE.md`, "The pictures of the cars"). Chats keep the old ones for a while.
- **The names of the tabs stand in two places**, in the app and in the Worker. A new page of the app needs its name in both, and tests compare them.
- **When to think again:** when a copy of each saved build lies at Cloudflare ("After launch" in [the plan](../../PLAN.md#after-launch)). Then a short link can show its car too.
