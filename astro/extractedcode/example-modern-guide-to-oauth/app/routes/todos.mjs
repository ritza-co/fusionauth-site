import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const directoryName = path.dirname(fileURLToPath(import.meta.url));

export const router = express.Router();
router.get('/', (req, res, next) => { res.sendFile(path.join(directoryName, '..', 'public', 'todos.html')); });
