import cookieParser from 'cookie-parser';
import express from 'express';
import expressSession from 'express-session';
import path from 'path';
import { fileURLToPath } from 'url';

import {router as indexRouter} from './routes/index.js';
import {router as todosRouter} from './routes/todos.js';
import {router as todosApiRouter} from './routes/todosapi.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(expressSession({ resave: false, saveUninitialized: false, secret: 'setec-astronomy' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/', indexRouter);
app.use('/todos', todosRouter);
app.use('/api/todos', todosApiRouter);

app.use(function(req, res, next) { res.sendStatus(404); });

app.use(function(err, req, res, next) {
  res.status(err.status || 500);
  res.send(`<h1>${err.message}</h1><h2>${err.status || 500}</h2><pre>${req.app.get('env') === 'development' ? err.stack : ''}</pre>`);
});

export default app;
