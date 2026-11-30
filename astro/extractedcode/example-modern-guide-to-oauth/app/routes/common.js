import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from './config.js';

const jwksUri = config.authServerUrl + '/.well-known/jwks.json';
const jwksClient = createRemoteJWKSet(new URL(jwksUri));

// Every helper lives on this one object so callers write common.parseJWT
// and the module keeps a single export. Method shorthand makes each helper
// a real named function (hoisted, with a useful name in stack traces)
// instead of an anonymous arrow assigned to a property, matching the
// function-declaration style used in public/todos.js. The old
// common.getTodo (singular) is gone: `return` inside forEach never
// propagated, so it always resolved to null, and nothing called it.
export const common = {
  todos: [],

  async parseJWT(unverifiedToken, nonce) {
    try {
      const { payload } = await jwtVerify(unverifiedToken, jwksClient, { audience: config.clientId, issuer: config.issuer });
      if (nonce && nonce !== payload.nonce) {
        console.log("nonce doesn't match " + nonce + ", " + payload.nonce);
        return null;
      }
      return payload;
    }
    catch(err) {
      console.log(err);
      throw err;
    }
  },

  async refreshJWTs(refreshToken) {
    console.log("refreshing.");
    // POST refresh request to Token endpoint
    const form = new FormData();
    form.append('client_id', config.clientId);
    form.append('grant_type', 'refresh_token');
    form.append('refresh_token', refreshToken);
    const authValue = 'Basic ' + Buffer.from(config.clientId + ":" + config.clientSecret).toString('base64');
    const response = await fetch(config.authServerUrl + '/oauth2/token', {
      method: 'POST',
      headers: { 'Authorization': authValue },
      body: form
    });
    const data = await response.json();
    const accessToken = data.access_token;
    const idToken = data.id_token;
    const refreshedTokens = {};
    refreshedTokens.accessToken = accessToken;
    refreshedTokens.idToken = idToken;
    return refreshedTokens;
  },

  async validateToken(accessToken, clientId, expectedAud, expectedIss) {
    const form = new FormData();
    form.append('token', accessToken);
    form.append('client_id', clientId); // FusionAuth requires this for authentication
    try {
      const response = await fetch(config.authServerUrl + '/oauth2/introspect', { method: 'POST', body: form });
      if (response.status === 200) {
        const data = await response.json();
        if (!data.active) return false; // if not active, we don't get any other claims
        return (expectedAud === data.aud && expectedIss === data.iss);
      }
    }
    catch (err) { console.log(err); }
    return false;
  },

  async retrieveUser(accessToken) {
    try {
      const response = await fetch(config.authServerUrl + '/oauth2/userinfo', { headers: { 'Authorization': 'Bearer ' + accessToken } });
      if (response.status === 200) return response.json();
      return null;
    }
    catch (err) { console.log(err); }
    return null;
  },

  completeTodo(id) {
    const todosToUpdate = common.getTodos();
    todosToUpdate.forEach((oneTodo) => { if (oneTodo.id === id) oneTodo.done = true; });
  },

  uncompleteTodo(id) {
    common.getTodos().forEach((oneTodo) => { if (oneTodo.id === id) oneTodo.done = false; });
  },

  getTodos() {
    if (common.todos.length === 0) {
      // pull from the database in real world
      common.todos.push({ 'id': 1, 'task': 'Get milk', 'done': true });
      common.todos.push({ 'id': 2, 'task': 'Read OAuth guide', 'done': false });
    }
    return common.todos;
  },

  async authorizationCheck(req, res) {
    const accessToken = req.cookies.access_token;
    if (!accessToken) return false;
    try {
      await common.parseJWT(accessToken);
      return true;
    }
    catch (err) {
      console.log(err);
      return false;
    }
  },
};
