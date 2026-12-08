const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const cols = await queryInterface.describeTable('users');
  if (!cols.avatar_path) {
    await queryInterface.addColumn('users', 'avatar_path', {
      type: DataTypes.STRING(500),
      allowNull: true,
    });
  }
}

module.exports = { up };
