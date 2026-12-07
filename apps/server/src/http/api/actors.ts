/** Turns stored actors (a user id, "token:<id>" or "github:<login>") into readable names. */
import type { Services } from '../../services.ts';

export async function actorNames(
  services: Services,
  projectId: string,
  actors: string[],
): Promise<(actor: string) => string> {
  const tokenNames = await services.tokens.names(projectId);
  const names = new Map<string, string>();
  for (const actor of new Set(actors)) {
    if (actor.startsWith('token:')) {
      names.set(actor, `Token “${tokenNames.get(actor.slice('token:'.length)) ?? 'deleted'}”`);
    } else if (actor.startsWith('github:')) {
      names.set(actor, `${actor.slice('github:'.length)} on GitHub`);
    } else {
      const user = await services.identity.findById(actor);
      names.set(actor, user ? user.name || user.email : 'A removed account');
    }
  }
  return (actor) => names.get(actor) ?? actor;
}
