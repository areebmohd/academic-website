require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { DataTypes } = require('sequelize');
const { sequelize } = require('./sequelize');

async function runMigrations(dbInstance = sequelize) {
  const queryInterface = dbInstance.getQueryInterface();

  await queryInterface.createTable('SequelizeMeta', {
    name: { type: DataTypes.STRING(255), primaryKey: true, allowNull: false },
  });

  const [appliedRows] = await dbInstance.query('SELECT name FROM "SequelizeMeta"');
  const applied = new Set(appliedRows.map((r) => r.name));

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.js')).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const migration = require(path.join(migrationsDir, file));
    const apply = async (transaction) => {
      await migration.up(queryInterface, transaction);
      await dbInstance.query('INSERT INTO "SequelizeMeta" (name) VALUES (?)', {
        replacements: [file], transaction,
      });
    };
    if (migration.transactional) await dbInstance.transaction(apply);
    else await apply();
  }
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      console.log('Migrations completed successfully.');
      await sequelize.close();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await sequelize.close();
      process.exit(1);
    });
}

module.exports = { runMigrations };
