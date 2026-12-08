const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('activity_logs', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    },
    action: { type: DataTypes.STRING(40), allowNull: false },
    entity_type: { type: DataTypes.STRING(60), allowNull: false },
    entity_id: { type: DataTypes.STRING(60), allowNull: true },
    details_json: { type: DataTypes.TEXT, allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('activity_logs', ['user_id'], { name: 'idx_activity_user' });
  await queryInterface.addIndex('activity_logs', ['entity_type'], { name: 'idx_activity_entity' });
}

async function down(queryInterface) {
  await queryInterface.dropTable('activity_logs');
}

module.exports = { up, down };
