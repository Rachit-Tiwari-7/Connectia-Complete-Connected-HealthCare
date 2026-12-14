const endpoint = 'https://uwjsfcdepvkbhrftpcdh.supabase.co';
const key = 'sb_publishable_cMtJ_x-CbQ0RoGdfwwsjxQ_8vtTwk3Y';
const storageKey = 'connectia-auth-v1';
let session;
try { session = JSON.parse(sessionStorage.getItem(storageKey)); } catch { session = null; }
let refreshing;

async function request(path, payload, token) {
  const response = await fetch(endpoint + path, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.message || result.msg || 'Connectia could not reach Supabase.');
    error.code = result.code;
    error.status = response.status;
    throw error;
  }
  return result;
}

function remember(value) {
  session = value ? { token: value.access_token, refresh: value.refresh_token, expires: Date.now() + value.expires_in * 1000 } : null;
  if (session) sessionStorage.setItem(storageKey, JSON.stringify(session));
  else sessionStorage.removeItem(storageKey);
}

export const signedIn = () => Boolean(session?.token);

export async function signIn(email, password) {
  remember(await request('/auth/v1/token?grant_type=password', { email, password }));
}

export async function signOut() {
  const token = session?.token;
  remember(null);
  if (token) await fetch(endpoint + '/auth/v1/logout?scope=local', {
    method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + token },
  });
}

async function call(method, action, args) {
  if (!signedIn()) throw new Error('Sign in to Connectia.');
  if (session.expires < Date.now() + 30000) {
    refreshing ??= request('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh })
      .then(remember).catch((error) => {
        if (error.status === 400 || error.status === 401) remember(null);
        throw error;
      }).finally(() => { refreshing = null; });
    await refreshing;
  }
  return request('/rest/v1/rpc/' + method, { action, args }, session.token);
}

export const workspace = (action, args = {}) => call('connectia_workspace', action, args);
export const identityDemo = (action, args = {}) => call('connectia_identity_demo', action, args);
