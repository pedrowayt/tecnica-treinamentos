const { closeDatabase, hasDatabase, migrate, seedSchedules } = require('../db');

if (!hasDatabase()) {
  console.error('Defina DATABASE_URL antes de executar as migrações.');
  process.exit(1);
}

migrate()
  .then(seedSchedules)
  .then(() => console.log('Migração concluída.'))
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(closeDatabase);
