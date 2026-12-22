import { canAccessHermesAdmin } from './hermes-admin-access';
import { getSession } from './server';

export async function cmsAdmin() {
  return canAccessHermesAdmin((await getSession())?.user);
}
