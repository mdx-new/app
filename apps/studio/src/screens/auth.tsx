/** First-run setup and signing in: the screens a person sees before the dashboard. */
import { useSearch } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { api, auth } from '../api.ts';
import { useSession } from '../data.ts';
import { useAction } from '../ui/action.ts';
import { Button } from '../ui/button.tsx';
import { TextField } from '../ui/field.tsx';
import { Icon } from '../ui/icon.tsx';
import { Callout, Loaded } from '../ui/states.tsx';

export function AuthLayout({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · Dashboard`;
  }, [title]);
  return (
    <main className="st-auth">
      <div className="st-auth-card">
        <div className="brand st-auth-brand">
          <span className="brand-mark">
            <Icon name="file-text" />
          </span>
          <span>MDX.new</span>
        </div>
        <h1>{title}</h1>
        <p className="ds-muted">{intro}</p>
        {children}
      </div>
    </main>
  );
}

export function SetupScreen() {
  const session = useSession();
  const [form, setForm] = useState({ token: '', name: '', email: '', organization: '' });
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
    required: true,
  });
  const setup = useAction(() => api.post<{ signInUrl: string }>('/setup', form), {
    inline: true,
    // The server answers with a one-time sign-in address; following it signs the new owner in.
    onDone: ({ signInUrl }) => location.assign(signInUrl),
  });

  return (
    <Loaded query={session}>
      {({ needsSetup }) =>
        needsSetup ? (
          <AuthLayout title="Set up your server" intro="Create the first owner. You only do this once.">
            <form
              className="ds-stack"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                setup.run();
              }}
            >
              <TextField
                label="Setup token"
                {...field('token')}
                autoComplete="off"
                spellCheck={false}
                hint="Printed in the server log when it first starts. It begins with “setup_”."
                error={setup.errorFor('token')}
              />
              <TextField
                label="Your name"
                {...field('name')}
                autoComplete="name"
                error={setup.errorFor('name')}
              />
              <TextField
                label="Your email"
                type="email"
                {...field('email')}
                autoComplete="email"
                error={setup.errorFor('email')}
              />
              <TextField
                label="Organization"
                {...field('organization')}
                autoComplete="organization"
                hint="Your company or team name."
                error={setup.errorFor('organization')}
              />
              {setup.errorFor() && <Callout tone="danger">{setup.errorFor()}</Callout>}
              <Button type="submit" variant="primary" busy={setup.busy}>
                Create owner account
              </Button>
            </form>
          </AuthLayout>
        ) : (
          <AuthLayout title="This server is set up" intro="An owner already exists.">
            <a className="ds-btn ds-btn--primary" href="/_studio/">
              Open the dashboard
            </a>
          </AuthLayout>
        )
      }
    </Loaded>
  );
}

const LINK_ERRORS: Record<string, string> = {
  EXPIRED_TOKEN: 'That sign-in link has expired. Ask for a new one.',
  INVALID_TOKEN: 'That sign-in link was already used or is not valid. Ask for a new one.',
  signup_disabled: 'No account exists for that address. Ask an admin to invite you.',
  account_not_linked: 'This address already signs in another way. Use the method you used before.',
};

export function SignInScreen() {
  const session = useSession();
  const { error } = useSearch({ strict: false }) as { error?: string };
  const [email, setEmail] = useState('');
  const sendLink = useAction(
    () =>
      auth('/sign-in/magic-link', {
        email,
        callbackURL: '/_studio/',
        errorCallbackURL: '/_studio/sign-in',
      }),
    { inline: true },
  );
  const [sent, setSent] = useState(false);
  const provider = useAction(
    (id: string) =>
      auth<{ url: string }>('/sign-in/social', {
        provider: id,
        callbackURL: '/_studio/',
        errorCallbackURL: '/_studio/sign-in',
      }),
    { inline: true, onDone: ({ url }) => location.assign(url) },
  );

  return (
    <Loaded query={session}>
      {({ signIn, user }) => {
        if (user) {
          location.replace('/_studio/');
          return null;
        }
        const nothing = !signIn.magicLink && signIn.providers.length === 0;
        return (
          <AuthLayout title="Sign in" intro="Manage your documentation projects.">
            {error && (
              <Callout tone="danger">{LINK_ERRORS[error] ?? 'Signing in did not work. Try again.'}</Callout>
            )}
            {sent ? (
              <div className="ds-stack">
                <Callout tone="info">
                  If {email} can sign in here, a link is on its way. It works once and expires in 15 minutes.
                </Callout>
                <Button variant="ghost" onClick={() => setSent(false)}>
                  Use a different address
                </Button>
              </div>
            ) : (
              <div className="ds-stack">
                {signIn.providers.map((item) => (
                  <Button key={item.id} busy={provider.busy} onClick={() => provider.run(item.id)}>
                    Continue with {item.label}
                  </Button>
                ))}
                {signIn.magicLink && (
                  <form
                    className="ds-stack"
                    onSubmit={(event) => {
                      event.preventDefault();
                      sendLink.run(undefined, { onSuccess: () => setSent(true) });
                    }}
                  >
                    <TextField
                      label="Email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      error={sendLink.errorFor()}
                    />
                    <Button type="submit" variant="primary" busy={sendLink.busy}>
                      Email me a sign-in link
                    </Button>
                  </form>
                )}
                {provider.errorFor() && <Callout tone="danger">{provider.errorFor()}</Callout>}
                {nothing && (
                  <Callout tone="warning">
                    No way to sign in is configured. The person who runs this server needs to add mail
                    settings or a sign-in provider.
                  </Callout>
                )}
              </div>
            )}
          </AuthLayout>
        );
      }}
    </Loaded>
  );
}
