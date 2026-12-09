const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('syllabus_topics')) {
    await queryInterface.createTable('syllabus_topics', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      group_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'groups', key: 'id' },
        onDelete: 'CASCADE',
      },
      subject_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'subjects', key: 'id' },
        onDelete: 'CASCADE',
      },
      title: { type: DataTypes.STRING(200), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      unit_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'pending' },
      completed_date: { type: DataTypes.STRING(20), allowNull: true },
      updated_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    await queryInterface.addIndex('syllabus_topics', ['group_id', 'subject_id']);
  }
}

module.exports = { up };
