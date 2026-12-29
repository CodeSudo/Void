import { createCatalogHandler } from '../server/catalog.js';

export default { fetch: createCatalogHandler(process.env) };
