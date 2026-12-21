# The practice endpoint: your test server

**Never send real personal data here.** No real names, ID numbers, phone numbers, email addresses or passwords, yours or anyone else's. Make them up: "Sam Test", "sam@example.com", "0000000000".

## What is it?

When your practical says "post the form to a test API" or "use httpbin", use this instead. It is a pretend server that GRIT Hub runs for you. You send it something from your page and it answers, so you can check your code really sent the right thing.

Your facilitator will give you the address. It looks like this:

```
https://<address from your facilitator>/api/practice
```

Write it once in your code (`const API = "https://.../api/practice"`) and add the ending to it. Do not put a `/` at the very end.

## What can it do?

| Send this | You get back |
| --- | --- |
| `POST` to `/post` (JSON, a form, or a form with a file) | Everything it received, so you can see what your page really sent. For a file it shows the name, type and size only; it never keeps the file. |
| `GET` to `/get?name=Sam` | The values in the address. |
| `POST` JSON to `/orders` (or any name you like: `/notes`, `/tasks`) | It saves it and answers **201** with a new `id`. |
| `GET` to `/orders` or `/orders/2` | Everything you saved, or one item. |
| `GET` to `/slow?ms=3000` | An answer after 3 seconds (the most is 10). Use it to test your "Loading..." message. |
| `GET` to `/fail` | Always an error (500). Use it to test your error message. |

A saving example:

```js
const res = await fetch(`${API}/orders?key=my-made-up-word`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ item: "bread", qty: 2 }),
});
const saved = await res.json(); // { id: 1, item: "bread", qty: 2 }
```

## Your own space

Everyone shares one pile unless you add a key: `?key=my-made-up-word` on the address. Pick a word nobody else will pick, **not your name**. Anyone who knows your key can see what you saved, so it is not a password.

## The rules

- **Everything is deleted after 24 hours.** It is for practice, not for keeping anything.
- A collection keeps the newest 100 items. Each item can be 16 KB at most (about 4 pages of text).
- You can send about 60 requests a minute. If you loop and go too fast you get a **429** message telling you how long to wait.
- If the facilitator switches it off, you get a **503** message. Ask them.

## When something goes wrong

| What you see | What it usually means |
| --- | --- |
| **415** | You forgot the header `Content-Type: application/json` when saving. |
| **400** | The JSON is broken, or it is not an object like `{ "a": 1 }`, or your key has spaces or odd characters. |
| **404** | The address has a typo, or that item does not exist (any more). |
| **429** | Too many requests. Wait and try again. |
| **500** from `/fail` | That is the point. Show your user a friendly message. |
| "CORS error" in the console | Check the address first (a typo or a `/` on the end). Then look in the Network tab for the real status. |

## Live messages (WebSockets)

For the live-chat practicals your facilitator gives you a second address that starts with `wss://`. Add `?room=my-made-up-word` to get a room of your own. The same personal-data rule applies, and nothing you send is kept. The live server sleeps when nobody uses it, so if your first connection fails, wait a minute and try again. When someone leaves, the "Someone disconnected" message and the number online can take about 10 seconds to update. That is the server, not your code.
