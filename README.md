# BuKiCuTi

A browser game about a hotpot shop of your own: Jianyang, 1994, one table and ¥40.00 to start with. Run the kitchen yourself, learn from an old cookbook and a neighbour who cooks, and decide what to do when things get busy.

That is where it is heading. It is early days: today you can run a one-table lunch by yourself, day after day.

![The shop on the waterfront early on day 1, with the shopkeeper on the pavement outside](.github/images/street.jpg)

## What you can play today

- **Name your shop** on the first page. The clock waits until you open the door.
- **Walk in from the street.** Click or tap to walk, drag to look around, scroll or pinch a trackpad to zoom. Press E to use what is in front of you, and P to pause.
- **Order ingredients** at the writing desk. Riverside Produce is fresher and arrives in two game hours, about a minute of play. Valley Wholesale is cheaper and takes four times as long.
- **Collect the delivery** by the door and put it in the fridge. Food ages, and much faster out of the cold.
- **Learn the Sichuan broth** from the old cookbook or by calling Auntie Luo, your neighbour, practise it, then cook a batch.
- **Portion trays** at the prep island and **heat a pot** on the stove.
- **Serve lunch.** Turn the sign by the door, take each guest's order, bring them their pot, get paid and clear the table. Guests who wait too long leave.
- **Decide about the line.** Once word gets round and a line forms at the door, your neighbour asks at the sign what you will do for those who wait. Choose tea, and you make a pot at the island and pour it at the door.
- **Keep a journal.** Open it from the pause screen: each lunch is one line in it, and pages are added as your shop goes on.
- **End the day** at the sign: see how it went, then sleep until 7 AM.
- **Watch the light change** with the clock, from sunrise to golden hour to a dark street with lit windows.
- **Keep an eye on things:** throw away what you don't want, and read the stock and cash report.
- **Know when to reorder.** From the second day, learn it from the cookbook or the supplier, then set a level for each food and be told when it runs low.
- **Close the page whenever you like.** The game saves itself in your browser and comes back paused at the same moment.

![The open fridge, with mushrooms and napa cabbage on its shelves, both still fresh](.github/images/fridge.jpg)

## Planned

- **Next:** a playtest of the first days, and tuning what it shows.
- **Later:** training a team, and shifts that go wrong and ask you to adapt.

## Run it

You need [Node.js](https://nodejs.org/) 22 (22.13 or newer) or 24, with npm. Tested with Node 22.22.3 and npm 11.15.0 on macOS. The game is made for desktop browsers first.

```bash
git clone https://github.com/James-hg/BuKiCuTi.git
cd BuKiCuTi
npm ci
npm run dev
```

Then open `http://localhost:3000/`. `npm ci` may warn about ESLint peer dependencies; the install still works.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` | Production build. Stop `npm run dev` first |
| `npm run start` | Serves the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next.js route types, then checks types with `tsc` |
| `npm run test` | Vitest tests |
| `npm run play` | Builds the game, then a script plays the first day in headless Chrome up to the second morning, reloading along the way, and checks that it all adds up. It takes about 6 minutes. Stop `npm run dev` first |
| `npm run play:stock` | The shorter run: orders and stores food and checks the stock report |
| `npm run play:story` | Builds the game, then on a four times faster clock plays both chapters of the story, and the end of the second with each answer. It takes about 10 minutes. Stop `npm run dev` first |
| `npm run art` | Redraws the pictures in `public/art` with Chrome, overwriting them. Only needed after changing the art |

`play`, `play:stock`, `play:story` and `art` need Google Chrome. If it is not in its usual place, set `CHROME_PATH`.

## How the code is laid out

Built with Next.js, React, strict TypeScript and PixiJS. Everything runs in the browser, with no backend or database. The game's rules are plain TypeScript: the screen sends them commands and draws what comes back. Tests sit beside the files they test.

```text
src/app/          the Next.js page
src/components/   the React interface: status bar, side panels, pause screen
src/game/
  content/        foods, suppliers, menu, places and timings
  core/           the game, its clock and its commands
  kitchen/        food, fridge, stove, trays and recipe
  trade/          orders, deliveries, cash and the report
  service/        rules for guests and the working day
  world/          walking and reaching things
  renderer/       draws it all with PixiJS
src/save/         keeps the game in the browser
public/art/       the game's pictures
tools/art/        draws those pictures
tools/play/       the script that plays the game
```

## License

[MIT](LICENSE) © 2026 Quan Minh Hoang
