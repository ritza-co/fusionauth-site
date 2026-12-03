import cookieParser from 'cookie-parser';
import express from 'express';
import expressSession from 'express-session';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

import {router as indexRouter} from './routes/index.mjs';
import {router as todosRouter} from './routes/todos.mjs';
import {router as todosApiRouter} from './routes/todosapi.mjs';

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

const server = http.createServer(app);
server.listen(3000);
server.on('error', onError);
server.on('listening', onListening);

function onError(error) {
  if (error.syscall !== 'listen') throw error;
  switch (error.code) {
    case 'EADDRINUSE':
      console.error('Port 3000 is already in use');
      process.exit(1);
      break;
    default:
      throw error;
  }
}

function onListening() {
  const addr = server.address();
  const bind = typeof addr === 'string' ? 'pipe ' + addr : 'port ' + addr.port;
  console.log('Listening on ' + bind);
}
