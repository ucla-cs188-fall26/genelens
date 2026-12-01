# BioLens project website

This folder contains a static, GitHub Pages-ready project case study.

## Preview locally

From this folder, run:

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Content to replace before submission

Search `index.html` for `Add`, `Replace`, and `needed` to find the intentionally marked placeholders for:

- participant count, roles, and real participant quotes;
- sketch and storyboard scans;
- observed usability-test findings.

The site does not invent these materials because the repository does not contain them.

## Publish with GitHub Pages

This folder can be used as the root of a Pages deployment workflow. If publishing directly from a branch in GitHub's settings, move the site to `/docs`, or configure a GitHub Actions workflow that uploads `website/` as the Pages artifact.
