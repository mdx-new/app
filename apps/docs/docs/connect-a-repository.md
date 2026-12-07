---
title: Connect a repository
description: Let your server build and publish the site from GitHub or any Git host.
pageType: how-to
---

You can publish in two ways. Pick one for each project.

| Way | What happens | Choose it when |
| --- | --- | --- |
| `docs deploy` | Your computer or CI builds the site and sends the result to the server | Your pages use your own components or plugins, or your Git host is not reachable from the server |
| A connected repository | The server fetches the repository and builds it itself | You want to push and have the site update with nothing else to set up |

> [!IMPORTANT]
> A server build never runs code from your repository. Components in `components/`, layout
> replacements and plugins are skipped, and the page shows a placeholder where a component was.
> If you need them, use `docs deploy`.

A server build also does not download anything from other addresses. An OpenAPI file has to be
in the repository rather than given as a web address.

## Any Git host

1. Open your project and choose **Repository**.
2. Under **Where is it?**, choose **Any Git host**.
3. Enter the `https://` address of the repository.
4. For a private repository, add an access token that can only read it. The server stores it
   encrypted and never shows it again.
5. Enter the branch to publish and, if `docs.config.json` is not at the top of the repository,
   the folder that holds it.
6. Choose **Connect and build**.

The server cannot hear about pushes from an ordinary Git host. Choose **Build now** after you
push.

## GitHub

With a GitHub App, every push to your branch publishes the site, every pull request gets a
preview that members can open, and GitHub shows the result next to the commit.

### Create the App (once per server)

The person who runs the server does this.

1. On GitHub, open **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Give it a name, and use your server's admin address as the homepage.
3. Set the **Webhook URL** to your admin address followed by `/_webhooks/github`, for example
   `https://admin.example.com/_webhooks/github`.
4. Make up a long random **Webhook secret** and keep it for the next step.
5. Under **Repository permissions**, set:
   - **Contents**: read-only
   - **Pull requests**: read-only
   - **Commit statuses**: read and write
   - **Metadata**: read-only (GitHub adds this itself)
6. Under **Subscribe to events**, tick **Push** and **Pull request**.
7. Create the App, note its **App ID**, and generate a **private key**. GitHub downloads it as
   a `.pem` file.

### Tell the server about it

Set these variables and restart the server.

| Variable | Value |
| --- | --- |
| `GITHUB_APP_ID` | The App ID |
| `GITHUB_APP_PRIVATE_KEY_FILE` | Where you saved the `.pem` file |
| `GITHUB_WEBHOOK_SECRET` | The webhook secret you made up |
| `GITHUB_API_URL` | Only for GitHub Enterprise Server: `https://your-host/api/v3` |

Treat the private key and the secret like passwords. Do not commit them.

### Connect a project

1. Open your project and choose **Repository**.
2. Choose a repository. If yours is missing, follow **Give the App access on GitHub**, then
   reload the page.
3. Check the branch and folder, then choose **Connect and build**.

Only the organization that was created when the server was set up can use the App, because the
App can read every repository it is installed on.

## When a build fails

The site stays as it was. Open **View log** next to the build to see which file has the
problem. Fix it and push again.

Pull requests from forks do not get previews, because anyone can open one.
