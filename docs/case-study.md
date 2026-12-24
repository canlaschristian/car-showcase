# Longhall: a car configurator where every option is data

I build business applications with .NET, Angular and SQL Server, and I had never made anything in 3D. I wanted to know whether someone like me could build something that feels like a car maker's showroom, and still have a back end worth reading. [longhall.dev](https://longhall.dev) is what came out: an old brick workshop at blue hour, five cars, and a configurator whose results you can share.

## The idea

Most 3D demos hard-code their options. Here, a paint is a few rows in SQL Server that name the material to change, its new colour, and the colour of the light wall behind the car. The Angular panel and the 3D engine both work from those rows. The engine knows six kinds of change, and no paint by name.

So a new paint takes no code. Neither does a new car: a script prepares its model in Blender, and a seed file holds its figures, options, prices and views. The hall has five bays, though, so a sixth car has to take the place of another.

## The hard parts

**The free database sleeps**, and it needs one to two minutes to wake up. So the showroom opens from a file that the build makes out of the API's own answers. Only *Save* and short links wait, and the page tries again until it has an answer. That must not save a car twice, so the browser makes the id of a saved car, and the server treats a repeat as the same request.

**A car that arrives while you walk held the picture.** Its detailed model has to be unpacked and sent to the graphics card, and one frame of that took 133 ms. A fast screen showed 29 pictures twice. Now a second thread unpacks the model, and the rest is cut into small pieces, one for each frame. Most flights show no picture twice any more, and none more than two.

**78 lamps are too many for a phone.** So Blender works out their light once, and the page gets it as one picture of 0.12 MB. On my desktop, the hall then took 1.0 ms of a frame on the graphics card, where the one before it, with a floor that mirrored its lights, had taken 2.2 ms.

## The result

| | |
|---|---|
| Desktop with a Radeon RX 9060 XT, 1080p | 180 frames a second, as many as its screen shows |
| iPhone 14 | 55 to 58 frames a second of the 60 that its screen shows |
| First view | 2.7 MB, with the first words after 0.5 s over LTE |
| Automated tests | more than 1,800, on every push |
| Running cost | $0 a month, and $12 a year for the domain |

## Questions

**Why is there no repository layer?** EF Core's `DbSet` already is one. Another layer would let the tests swap SQL Server for a fake, and a fake accepts what SQL Server refuses, such as a rim in the paint group. So the tests use the real one.

**What happens when two people save at once?** Neither notices. Every save is a new row with an id and a link of its own, and a saved car never changes. When the same request comes twice at the same moment, the primary key lets one in, and the other gets that car back as its answer. The server works out the price itself, so nobody can send a better one.

**What would come first with a paying customer?** A database that never sleeps, and then a page behind a sign-in where they change cars, options and prices themselves. Those are rows already.

**What did Claude Code get wrong?** It wrote most of the code, and the tests were green, but the hall looked cheap. Its first designs had the same light everywhere, with pools of light painted on the floor. The next one was made of brick and still did not look real. No test could tell: I saw it in the pictures. So I asked for lamps that you can point at and light that keeps to the laws of physics. The script that works out the light now checks it at 30 points before it saves anything. In the same way, my phone showed me a car's name that was cut off on its wall. A test looks at that now, on a screen as narrow as the phone's.

## What I would change

I would decide how the hall looks before I build it. The first one followed a video, took a whole milestone, and was replaced in the next. And I would measure on a laptop from the start: I had a fast desktop and a phone, and most visitors sit somewhere between the two.

The [code](../README.md), the [plan](../PLAN.md) and the [reasons for each decision](adr) are in this repository.
