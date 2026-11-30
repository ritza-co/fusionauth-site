// :snippet-start: generateSessionFunctions
import crypto from 'crypto';
// ...
function generateAndSaveState(req) {
  const state = crypto.randomBytes(64).toString('base64url');
  req.session.oauthState = state;
  return state;
}

function generateAndSaveCodeChallenge(req) {
  const codeVerifier = crypto.randomBytes(64).toString('base64url');
  req.session.oauthCode = codeVerifier;
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
}

function generateAndSaveNonce(req) {
  const nonce = crypto.randomBytes(64).toString('base64url');
  req.session.oauthNonce = nonce;
  return nonce;
}
// :snippet-end:

// :snippet-start: restoreSessionFunctions
function restoreState(req) {
  return req.session.oauthState; // Server-side session
}

function restoreCodeVerifier(req) {
  return req.session.oauthCode; // Server-side session
}

function restoreNonce(req) {
  return req.session.oauthNonce; // Server-side session
}
// :snippet-end:

// :snippet-start: generateCookieFunctions
// ...
function generateAndSaveState(req, res) {
  const state = crypto.randomBytes(64).toString('base64url');
  res.cookie('oauth_state', state, {httpOnly: true, secure: true});
  return state;
}

function generateAndSaveCodeChallenge(req, res) {
  const codeVerifier = crypto.randomBytes(64).toString('base64url');
  res.cookie('oauth_code_verifier', codeVerifier, {httpOnly: true, secure: true});
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
}

function generateAndSaveNonce(req, res) {
  const nonce = crypto.randomBytes(64).toString('base64url');
  res.cookie('oauth_nonce', nonce, {httpOnly: true, secure: true});
  return nonce;
}
// ...
// :snippet-end:

// :snippet-start: restoreCookieFunctions
function restoreState(req, res) {
  const value = req.cookies.oauth_state;
  res.clearCookie('oauth_state');
  return value;
}

function restoreCodeVerifier(req, res) {
  const value = req.cookies.oauth_code_verifier;
  res.clearCookie('oauth_code_verifier');
  return value;
}

function restoreNonce(req, res) {
  const value = req.cookies.oauth_nonce;
  res.clearCookie('oauth_nonce');
  return value;
}
// :snippet-end:

// :snippet-start: handleTokensSession
import expressSession from 'express-session';
app.use(expressSession({resave: false, saveUninitialized: false, secret: 'setec-astronomy'}));

function handleTokens(accessToken, idToken, refreshToken, req, res) {
  // Store the tokens in the session
  req.session.accessToken = accessToken;
  req.session.idToken = idToken;
  req.session.refreshToken = refreshToken;

  // Redirect to the To-do list
  res.redirect(302, '/todos');
}
// :snippet-end:

// :snippet-start: authorizationCheckSession
common.authorizationCheck = async (req, res) => {
  const accessToken = req.session.accessToken;
  if (!accessToken) {
    return false;
  }
  try {
    let jwt = await common.parseJWT(accessToken);
    return true;
  } catch (err) {
    console.log(err);
    return false;
  }
}
// :snippet-end:

// :snippet-start: handleTokensThirdParty
function handleTokens(accessToken, idToken, refreshToken, req, res) {
  // Store the tokens in the session
  req.session.accessToken = accessToken;
  req.session.idToken = idToken;
  req.session.refreshToken = refreshToken;

  // Call the third-party API
  const friendsResponse = await fetch('https://api.third-party-provider.com/profile/friends', { method: 'POST', headers: { 'Authorization' : 'Bearer '+accessToken } });
  if (friendsResponse.status == 200) {
    const json = await friendsResponse.json();
    req.session.friends = json.friends;

    // Optionally store the friends list in our database
    storeFriends(req, json.friends);
  }

  // Redirect to the To-do list
  res.redirect(302, '/todos');
}
// :snippet-end:

// :snippet-start: handleTokensDatabase
function handleTokens(accessToken, idToken, refreshToken, req, res) {
  // ...

  // Save the tokens to the database
  storeTokens(accessToken, refreshToken);

  // ...
}
// :snippet-end:

// :snippet-start: sendWuphf
// This is invoked like: http://localhost:3000/api/todos/complete/42
router.post('/api/todos/complete/:id', async (req, res, next) => {
  const authorized = await common.authorizationCheck(req, res);
  if (!authorized) return res.sendStatus(403);

  // First, complete the ToDo by id
  const idToUpdate = parseInt(req.params.id);
  common.completeTodo(idToUpdate);

  // Next, load the access and refresh token from the database
  const wuphfTokens = loadWUPHFTokens(user);

  // Finally, call the API
  const wuphfResponse = await fetch('https://api.wuphf.com/send', { method: 'POST', headers: {
        auth: { 'bearer': wuphfTokens.accessToken, 'refresh': wuphfTokens.refreshToken }
      }
    });
  // check for status, log if not 200

  // return all the todos
  const todos = common.getTodos();
  res.json(todos);
});
// :snippet-end:
