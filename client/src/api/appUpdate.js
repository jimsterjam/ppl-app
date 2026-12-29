import { createResourceApi } from './http'

const api = createResourceApi('app-update', { timeout: 5000 })

/** Store-Version und Mindestversion vom Server (öffentlich, ohne Anmeldung). */
export async function fetchAppUpdateInfo() {
  const { data } = await api.get('')
  return { latestVersion: data?.latestVersion || null, minVersion: data?.minVersion || null }
}
