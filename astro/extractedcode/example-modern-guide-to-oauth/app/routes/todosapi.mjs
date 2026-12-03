import express from 'express';
import {common} from './common.mjs';

export const router = express.Router();

// :snippet-start: getTodosRoute
router.get('/', async (req, res, next) => {
  try {
    const authorized = await common.authorizationCheck(req, res);
    if (!authorized) return res.sendStatus(403);
    const todos = common.getTodos();
    res.json(todos);
  }
  catch (err) {
    console.log(err);
    return res.sendStatus(500);
  }
});
// :snippet-end:

router.post('/complete/:id', async (req, res, next) => {
  try {
    const authorized = await common.authorizationCheck(req, res);
    if (!authorized) return res.sendStatus(403);
    const idToUpdate = parseInt(req.params.id);
    common.completeTodo(idToUpdate);
    /*
    // Next, load the access and refresh token from the database
    const wuphfTokens = loadWUPHFTokens(user);

    // Finally, call the API
    const wuphfResponse = await fetch('https://api.wuphf.com/send', { method: 'POST', headers: {
          auth: { 'bearer': wuphfTokens.accessToken, 'refresh': wuphfTokens.refreshToken }
        }
      });
    // check for status, log if not 200
    */
    const todos = common.getTodos();
    res.json(todos);
  }
  catch (err) { console.log(err); }
});

router.post('/uncomplete/:id', async (req, res, next) => {
  try {
    const authorized = await common.authorizationCheck(req, res);
    if (!authorized) return res.sendStatus(403);
    const idToUpdate = parseInt(req.params.id);
    common.uncompleteTodo(idToUpdate);
    const todos = common.getTodos();
    res.json(todos);
  }
  catch (err) { console.log(err); }
});