// Öffentlicher Endpunkt für den Update-Hinweis der App (ohne Anmeldung, ohne Nutzerdaten): siehe utils/appUpdate.js.
import express from 'express';
import { createStoreVersionLookup, readMinVersion } from '../utils/appUpdate.js';

const router = express.Router();
const getStoreVersion = createStoreVersionLookup({ country: process.env.APP_STORE_COUNTRY || 'de' });

router.get('/', async (req, res) => {
  const latestVersion = await getStoreVersion();
  res.json({ latestVersion, minVersion: readMinVersion() });
});

export default router;
