const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const cols = await queryInterface.describeTable('ptm_slots');
  if (!cols.slot_type) {
    await queryInterface.addColumn('ptm_slots', 'slot_type', {
      type: DataTypes.STRING(24),
      allowNull: false,
      defaultValue: 'doubt',
    });
  }
}

module.exports = { up };
