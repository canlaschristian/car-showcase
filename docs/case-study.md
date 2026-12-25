# Longhall: a car configurator where every option is data

I build business applications with .NET, Angular and SQL Server, and I had never made anything in 3D. I wanted to know whether I could build something that feels like a car maker's showroom, and still have a back end worth reading. [longhall.dev](https://longhall.dev) is what came out: an old brick workshop at blue hour, with five cars to configure and to share.

**The idea.** Most 3D demos hard-code their options. Here, a paint is a few rows in SQL Server that name the material to change, its new colour, and the colour of the wall behind the car. The Angular panel and the 3D engine both work from those rows, so a new paint takes no code. A new car takes none in the page or the API either: its model is prepared in Blender, with the help of a script, and a seed file holds its figures, options, prices and views.

**The hard parts.**

- **The free database sleeps**, and it needs one to two minutes to wake up. So the showroom opens from a file that the build makes out of the API's own answers, and only short links wait, one that you make and one that you open. The page then keeps asking, for up to three minutes, while you look around. So that this never saves a car twice, the browser makes its id, and the server treats a repeat as the same request.
- **A car that arrived while you walked** held the picture for 133 ms, because everything that the graphics card needs for it was made ready in one frame. Now a second thread unpacks its model, and the rest is done in small pieces, one in each frame. A fast screen used to repeat 29 frames at that moment. Now it repeats none on most ways to a car, and at most two.
- **78 lamps** are too many for a phone. So Blender works out their light once, and the page gets it as one picture of 0.12 MB.

**The result.** 180 frames a second on a desktop with a Radeon RX 9060 XT, as many as its screen shows, and 55 to 58 of 60 on an iPhone 14. The first view is 2.2 MB. More than 2,000 automated tests run on every push. It costs $0 a month, and $12 a year for the domain. [How each number was measured](performance.md).

## Questions

**Why is there no repository layer?** EF Core's `DbSet` already is one. Another layer would let the tests swap SQL Server for a fake, and a fake accepts what SQL Server refuses, such as a rim in the paint group. So the tests use the real one.

**What happens when two people save at once?** Neither notices. Every save is a new row with an id and a link of its own, and a saved car never changes. When the same request comes twice at the same moment, the primary key lets one in, and the other gets that car back as its answer.

**What would come first with a paying customer?** A database that never sleeps. Then a page behind a sign-in where they change cars, options and prices themselves, because those are rows already.

**What did Claude Code get wrong?** It wrote most of the code, and every test was green, but the hall looked cheap. The light was the same everywhere, and pools of light were painted on the floor. No test could tell. I saw it in the pictures, and asked for lamps that you can point at and light that keeps to the laws of physics. Now the script that works out the light checks it at 30 points before it saves anything.

**What would I do differently?** Decide how the hall looks before building it: the first one took a whole milestone, and the next one replaced it. And measure on a laptop from the start. I had a fast desktop and a phone, and most visitors sit somewhere between the two.

The [code](../README.md), the [plan](../PLAN.md) and the [reasons for each decision](adr) are in this repository.
