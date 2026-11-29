# Real Deal Check

Is that sale really a sale? Explains the "was" price, works out the unit price and remembers prices you saw.

Lots of shops show a crossed-out "was" price that the item rarely sold at. Real Deal Check reads the product page you are on and tells you, in plain words, what that discount is based on and whether the prices you saw before back it up.

- A clear verdict: Looks real, Not proven, or Be careful
- Your own price history for the item, with a small chart (kept on your computer)
- Unit price: the store's own, or worked out from the title ("12 oz, Pack of 6" = 72 oz)
- Optional "Remember prices automatically" for five stores (Amazon, Walmart, Target, Best Buy, Steam), off until you switch it on

It is not a full price history of the store: it knows what the page says and the prices you saw yourself.

## Screenshots

![inflated discount](docs/screenshots/1-inflated-discount.png)
![lowest seen](docs/screenshots/2-lowest-seen.png)
![unit price](docs/screenshots/3-unit-price.png)
![saved items](docs/screenshots/4-saved-items.png)

(The shop is fictional and the earlier-day prices are demo data.)

## Install

**From the Chrome Web Store:** search for "Real Deal Check" (publisher: Fortune Made LLC).

**Or load it unpacked** (to try your own changes):

1. Download or clone this repository.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the `extension/` folder.

## Build and test

There is nothing to build: the `extension/` folder is the extension, plain JavaScript with no dependencies. To run the tests (Node 20 or newer):

```
npm test
```

## Privacy

No account, no server, no ads, no affiliate links, no network requests at all. Your price history stays in Chrome on this computer; delete one item or all of them any time.

This extension does not call any backend of ours. Full text: [PRIVACY.md](PRIVACY.md).

## Permissions

- `activeTab`, `scripting`: read the product page you are on, only after you click the icon.
- `storage`: your own price history, local only.
- Optional access to the five stores above: asked for only if you turn on automatic remembering, removed when you turn it off.

The reasons for each, in detail: [PERMISSIONS.md](PERMISSIONS.md).

## License

MIT, Copyright (c) 2026 Fortune Made LLC. See [LICENSE](LICENSE). Made by [Fortune Made](https://fortunemadeusa.com). Questions: hello@fortunemadeusa.com.
