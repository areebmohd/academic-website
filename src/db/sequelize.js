const path = require('path');
const { Sequelize } = require('sequelize');

function createSequelizeInstance() {
  const dialect = process.env.DB_DIALECT || 'sqlite';

  if (dialect === 'postgres') {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is required when DB_DIALECT=postgres');
    }
    return new Sequelize(process.env.DATABASE_URL, {
      dialect: 'postgres',
      logging: false,
      dialectOptions: process.env.DB_SSL === 'true'
        ? { ssl: { require: true, rejectUnauthorized: false } }
        : {},
    });
  }

  const storagePath = process.env.DB_STORAGE
    ? path.resolve(process.cwd(), process.env.DB_STORAGE)
    : path.resolve(process.cwd(), 'db/platform.sqlite');

  return new Sequelize({
    dialect: 'sqlite',
    storage: storagePath,
    logging: false,
  });
}

const sequelize = createSequelizeInstance();

module.exports = { sequelize, createSequelizeInstance };
