# Beatrice

Beatrice is an AI editor who lives under your page. You write something clumsy, click her name, and she suggests cleaner sentences. You decide what stays.

**Try it here:** https://beatrice-vqi.sprites.app

![Beatrice on the day desk](images/cover.png)

I built this for [Hackmas](https://fly.io/hackmas/) by Fly.io.

## What it does

You get one sheet of paper and a typewriter sound. As you type, the page highlights things you might want to fix:

* **Yellow:** this sentence is hard to read
* **Red:** this sentence is very hard to read
* **Blue:** an adverb you may not need
* **Green:** passive voice
* **Purple:** a wordy phrase with a simpler option

The highlights run right in your browser, so no AI is needed for those.

When you want a second opinion, click **Beatrice**. She reads the whole page and shows you her edits one at a time. You can replace, skip, or save each one for later. She's an AI and she gets things wrong sometimes, so give every edit a quick look.

Prefer to write at night? Select the moon in the top right corner to switch to the evening desk, and the sun to switch back.

![Beatrice on the evening desk](images/evening.png)

## How it works

The app is plain HTML, CSS, and JavaScript. There's no framework and no build step.

Beatrice runs on a [Sprite](https://sprites.dev) and talks to Gemini through a Sprites connector. The connector holds the API key, so the key never touches this code or your browser.

She works in a loop. She reads your page, suggests edits, and the server checks each one. If an edit doesn't match your text or is still too long, she gets it back and tries again.

## Your writing

Your page is saved in your own browser. It only goes to the server and Gemini when you ask for an edit. The server doesn't save it.

## Run it yourself

You'll need Node and Caddy. Run these from the project folder in two terminals:

```
node server/rewrite.mjs
```

```
SITE_ROOT=$PWD caddy run
```

Then open http://localhost:8080. Writing and highlights work right away.

To get Beatrice's edits, run it on a Sprite that has a Gemini connector. The server finds the connector by itself.

## What's inside

* `index.html` is the page
* `js/desk.js` switches between the day and evening desk
* `js/prose.js` finds the highlights
* `js/app.js` runs the page and shows the edits
* `server/rewrite.mjs` is Beatrice
* `Caddyfile` serves the site

## Thanks

The font is Paper Mono by Paper Design, shared under the SIL Open Font License.
