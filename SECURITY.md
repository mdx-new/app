# Security policy

## Supported versions

MDX.new has not made a release yet. Until it does, security fixes land on `main` and there are
no maintained older versions.

Once 1.0 ships, the policy will be: the latest minor release of each major version gets
security fixes for at least 18 months after the next major version is published.

## Reporting a vulnerability

**Please do not open a public issue, pull request or discussion.**

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a
vulnerability**. Only the maintainers can see the report.

A useful report includes:

- What an attacker can do, in one sentence.
- The steps to reproduce it, ideally against `examples/kestrel` so the setup is not the
  variable.
- The date or commit of the code, and how you are running it: static, one container, or
  several.
- What you think the fix is, if you have an idea. This is welcome but never required.

## What to expect

These are aims of a small project, not a contract.

| When | What happens |
| --- | --- |
| Within 3 working days | A person replies to say the report arrived and is being looked at |
| Within 10 working days | An assessment: confirmed, not a vulnerability, or needs more information |
| Within 90 days | A fix, or a written explanation of why it will take longer |

We will credit you in the advisory and the release notes unless you ask us not to. If you
want to publish your own write-up, we will coordinate the date with you and will not ask you
to stay quiet after the fix ships.

## Scope

In scope, roughly in order of how much they matter:

| Area | Examples |
| --- | --- |
| **Reading a page you should not** | A private page, a gated audience, a draft, a preview, or a Markdown copy reachable without the right session or token |
| **Becoming someone else** | Session forgery, a sign-in flow that accepts the wrong identity, an invitation that can be claimed by the wrong account, a sign-in form that reveals whether an account exists |
| **Running code** | Any path where content from a repository is executed on the server, or where a page can run script that is not a file of the site |
| **Secrets** | A model key, repository token, deploy token or `APP_SECRET` appearing in a log, an API response, an error message or a built site |
| **Reaching the network** | Server-side request forgery through a repository address, an OpenAPI source, a webhook or a model endpoint |
| **Writing where you should not** | Path traversal in a stored file, a build output, or a change proposal |
| **Cross-site requests** | A form or fetch from another origin that changes state without the CSRF check |

Out of scope:

- Anything that needs an already-compromised server, database or `APP_SECRET`.
- Missing security headers on a deployment that has been misconfigured, for example a proxy
  that strips them. Tell us anyway if the default configuration is wrong.
- Denial of service by volume. Rate limits exist, but "I can send many requests" is not a
  vulnerability.
- A dependency's own advisory with no path to exploit it here. Open a normal issue and we will
  upgrade.
- Self-XSS, or a user pasting script into their own browser console.
- Reports produced only by a scanner, with no demonstrated impact.

## The security model, in brief

The full picture - what is protected, who might attack it, and what is done about each - is in
the [threat model](./THREAT-MODEL.md). These are the properties the design is built around. A
report that shows one of them is false is a vulnerability, whatever the mechanism.

1. **Content is data, never code.** Server builds run in data mode: `import`, `export` and
   JavaScript expressions in MDX are refused with an explanation. A repository cannot make the
   server run anything.
2. **An agent proposes; a person decides.** By default an agent can only propose a change.
   Letting one apply changes takes a deliberate choice (`docs mcp --apply`, or an agent token
   with the `apply` scope), and on a server an applied change still arrives as a pull request.
   No agent tool publishes a site or changes who may read it.
3. **Secrets are encrypted with a key that is not in the database.** `APP_SECRET` derives the
   encryption and signing keys, so a copy of the database alone reveals no model keys or
   repository tokens.
4. **Tokens are stored as hashes.** A deploy token or agent token is shown once. Revoking one
   takes effect on the next call, because the check happens on every call.
5. **Two origins are better than one.** `DOCS_URL` and `ADMIN_URL` are meant to be different
   hostnames, so a script injected into a documentation page cannot act as an administrator.
   The server warns at start when they share one.
6. **Pages carry a content security policy.** Scripts run only from files of the site, apart
   from the analytics you turn on deliberately.
7. **Nothing phones home.** There is no telemetry, no update check and no license server. The
   only outbound connections are the ones you configure: GitHub, your mail server, your model
   provider, your object storage.

## Safe harbour

We will not pursue or support legal action against anyone who:

- reports a vulnerability in good faith under this policy,
- tests against their own installation rather than someone else's,
- does not access, modify or exfiltrate data that is not theirs, and
- gives us a reasonable chance to fix the problem before publishing.

If a third party brings a claim against you for such research, we will make it clear that your
actions were authorized by this policy.

## Hardening a deployment

The [self-hosting guide](apps/docs/docs/self-hosting.md) covers the settings that matter:
separate origins, `TRUSTED_PROXIES`, a real mail server, and a copy of `APP_SECRET` kept apart
from backups. The
short list:

- Set `DOCS_URL` and `ADMIN_URL` to different hostnames.
- Keep `APP_SECRET` in a secret manager, not in a compose file.
- Turn on HTTPS at the proxy and leave `TRUSTED_PROXIES` at `0` unless you know how many
  proxies are in front of the server.
- Leave `ALLOW_LOCAL_REPOS` off unless you are developing.
