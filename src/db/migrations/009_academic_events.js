const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('academic_events')) {
    await queryInterface.createTable('academic_events', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      title: { type: DataTypes.STRING(200), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      event_date: { type: DataTypes.STRING(20), allowNull: false },
      event_type: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'event' },
      group_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'groups', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    await queryInterface.addIndex('academic_events', ['event_date']);
  }
}

module.exports = { up };
