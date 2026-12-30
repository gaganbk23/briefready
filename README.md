# BriefReady

Turns a client's request into an evidence-backed project brief, in six steps.

## Prerequisites
- Node.js 24 and npm (`package.json` asks for `24.x`; other versions show an `EBADENGINE` warning)
- Internet access during installation and during the build (the build downloads the Inter and Manrope fonts from Google Fonts)
- Git, and accounts with a Git host and a hosting provider, if you deploy

## Install and run locally
Run these in the folder that contains `package.json`. On Windows, use PowerShell or Command Prompt.

| Task | Command |
|---|---|
| Install exact versions | `npm ci` |
| Development server (http://localhost:3000) | `npm run dev` |
| Tests | `npm test` |
| Type check | `npx tsc --noEmit` |

The Python scripts in `tests/browser/` are optional browser tests. They need Python with Playwright and a running server, whose address you pass to the script.

## Production build and server
```
npm ci
npm run build
npm start
```
`npm start` serves the last build at http://localhost:3000. To use another port: `npm start -- -p 4000`.

## Hosting requirements
- A host that runs standard Next.js (App Router). This project does not use a static export.
- Node.js 24, install command `npm ci`, build command `npm run build`, start command `npm start` (Node server hosts only).
- HTTPS, which the copy buttons need (`localhost` also works).
- No environment variables, database, or `vercel.json`.

## Put the project on GitHub
You need Git installed. Run `git --version` to check. Sign in only through GitHub's own browser or app window.

1. On github.com, choose **New repository**, name it `briefready`, pick Private or Public, and do **not** add a README, .gitignore or licence.
2. Open a terminal in the folder that contains `package.json` and run, replacing `YOUR-USERNAME`:
```
git init -b main
git add .
git status
git commit -m "Prepare BriefReady for Vercel"
git remote add origin https://github.com/YOUR-USERNAME/briefready.git
git push -u origin main
```
In the `git status` list, check that `package.json`, `package-lock.json`, `app/`, `components/`, `lib/` and `types/` appear, and that `node_modules/`, `.next/` and `.env` files do not. If the commit asks who you are, set `git config user.name "Your Name"` and `git config user.email "you@example.com"`, then commit again.

GitHub Desktop works too (add this folder as a repository, then publish it). Avoid drag-and-drop on the website: it accepts at most 100 files at a time, and this project has more.

## Deploy to Vercel
Check Vercel's current terms first: you need an account you are eligible to use, and the free Hobby plan is for non-commercial use only.

1. On vercel.com, sign in (you can use GitHub), then choose **Add New > Project**.
2. Import the `briefready` repository. If it is not listed, give Vercel's GitHub app access to it.
3. Use these settings:

| Setting | Value |
|---|---|
| Framework Preset | Next.js (detected automatically) |
| Root Directory | `./` (the folder containing `package.json`) |
| Build, Output and Install settings | Defaults (no overrides) |
| Node.js Version | 24.x (also set by `package.json`) |
| Environment Variables | None |

4. Leave analytics and monitoring add-ons off.
5. Choose **Deploy**. If it fails, copy the first error from the build log.
6. Open the production address and complete the checklist. Later pushes to `main` redeploy automatically.

## Post-deployment checklist
Use sample data only. Saved work from `localhost` does not appear on the deployed address, which starts empty.

**Start and navigation**
- [ ] The homepage loads over HTTPS with its styles and fonts.
- [ ] The step bar and Back/Next navigation work, and unfinished steps cannot be skipped to.

**The six steps**
- [ ] Client Request: paste text or use Try an Example, then analyse it.
- [ ] Evidence Review: highlighted quotes match your request; decisions can be made.
- [ ] Project Brief: edit a section, add, edit and delete a note, tick a checklist item, and use Copy as Text and Copy as Markdown.
- [ ] Client Questions: add, edit and reorder questions, finalize the list, and use Copy Questions.
- [ ] Client Reply: use Try an Example Reply and check what is read from it.
- [ ] Review Changes: accept, reject and mark items; the brief changes only after Apply Approved Changes; Change History records the decisions.

**Saving and quality**
- [ ] After a refresh, the brief, questions, reply, decisions and history are still there.
- [ ] Clear Data removes everything, also after a refresh.
- [ ] On a phone, all six steps are usable without sideways scrolling.
- [ ] The browser console shows no errors (a missing `favicon.ico` is expected).
- [ ] The Network tab shows none of your typed text being sent.

## Environment variables
None.

## Local data and privacy
- Basic Mode analyses text in the browser with fixed rules. No AI service or API receives client text.
- Projects are saved in the browser's localStorage, unencrypted. Anyone using the same browser profile can see them.
- Data does not sync between devices or browsers. A different web address (including a preview address) starts empty.
- Clearing browser data, or choosing Clear Data, permanently removes the project.
- The hosting provider receives ordinary page requests (such as IP address and time) under its own policy.
