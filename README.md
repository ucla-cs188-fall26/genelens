<img src="docs/biolens-logo.jpg" alt="BioLens" width="520">

# BioLens

A genome workbench that runs in your browser: look at DNA in 3D, pull live gene
and annotation data from UCSC, edit sequences, run design optimizations, and
fine-tune a small function-to-DNA language model.

Everything below runs on your own machine. There is nothing to sign up for.

## 1. Install Node.js

You need **Node.js 20.19 or newer** (22 also works). Check what you have:

```sh
node --version
```

If that prints nothing, or a version below 20.19, install it from
[nodejs.org](https://nodejs.org/) and open a new terminal.

## 2. Get the code and its packages

```sh
git clone https://github.com/yum1234/BioLens-Example.git
cd BioLens-Example
npm ci
```

`npm ci` takes a few minutes the first time.

## 3. Run it

```sh
npm run dev
```

Then open **http://127.0.0.1:5173** in your browser.

That's it. A guest workspace is created for you automatically, so you can start
looking around straight away. If you want to keep your work under a name, use
**Register** in the app.

> The first time you open a region, BioLens downloads reference DNA and tracks
> from UCSC, so you need an internet connection for that. Everything it fetches
> is cached on disk, so the same region is fast afterwards.

To stop the app, press `Ctrl+C` in the terminal.

## Running the production build instead

`npm run dev` is for development: it reloads when files change. To serve the
built site from a single process:

```sh
npm run build
npm start
```

Then open **http://127.0.0.1:3001**.

## Where your data is kept

Workspaces, accounts, cached genome data and trained model files are written to
the `data/` folder in the project. Copy that folder to back your work up.

To keep it somewhere else, set `BIOLENS_DATA`:

```powershell
$env:BIOLENS_DATA = "D:\my-biolens-data"; npm start
```

```sh
BIOLENS_DATA=/path/to/my-data npm start
```

Run one server at a time per data folder.

## Optional: the machine-learning features

The Training panel's model training and inference run in Python, not in the
browser. They are optional — the rest of the app works without them. To set
them up, from the project folder:

```powershell
py -3.13 -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
```

On macOS or Linux:

```sh
python3 -m venv .venv
./.venv/bin/python -m pip install -r ml/requirements.txt
```

The first model run downloads public weights from Hugging Face and can take
several minutes before it produces anything.

## Common problems

**Port already in use.** Something else is on 5173 or 3001. Stop it, or give
the production server another port: `$env:PORT = "3010"; npm start` on Windows,
`PORT=3010 npm start` elsewhere. (`npm run dev` expects the API on 3001.)

**`npm ci` fails.** Check `node --version` is 20.19 or newer, then delete
`node_modules` and try again.

**A region shows no genes or tracks.** This usually means the UCSC request
failed. Check your internet connection and reload; the app distinguishes a
missing track from an empty one, so look at the evidence status panel for the
reason it recorded.

**The 3D view does not appear.** Your browser needs WebGL. The app offers a
conventional browser view instead when the 3D context is lost.

## Running the tests

```sh
npm test          # unit and component tests
npm run test:e2e  # browser tests (Playwright)
```

## Going further

- [Reference documentation](docs/reference.md) — every feature, the exact
  methods behind each optimization model, and the scientific limitations of
  what the app reports. **Read this before using any result scientifically.**
- [Workspace guide](problems/blender-workspace/README.md) — the immersive
  viewport, menus and annotation tools.

BioLens reports predictions and sequence matches, never experimental evidence.
Nothing it produces is a validated biological design.
