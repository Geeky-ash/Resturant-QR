import { resetData, DATA_DIR } from './store.js';

resetData();
console.log(`Cleared saved data in ${DATA_DIR}. Fresh menu and tables are created on the next start.`);
