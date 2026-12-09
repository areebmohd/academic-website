const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('ptm_slots')) {
    await queryInterface.createTable('ptm_slots', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      teacher_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      group_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'groups', key: 'id' },
        onDelete: 'SET NULL',
      },
      slot_date: { type: DataTypes.STRING(20), allowNull: false },
      start_time: { type: DataTypes.STRING(24), allowNull: false },
      end_time: { type: DataTypes.STRING(24), allowNull: false },
      title: { type: DataTypes.STRING(160), allowNull: false },
      meeting_mode: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'in_person' },
      meeting_link: { type: DataTypes.STRING(500), allowNull: true },
      status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'open' },
      booked_by_student_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'students', key: 'id' },
        onDelete: 'SET NULL',
      },
      booking_note: { type: DataTypes.STRING(500), allowNull: true },
      booked_at: { type: DataTypes.DATE, allowNull: true },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    await queryInterface.addIndex('ptm_slots', ['teacher_id', 'slot_date', 'status']);
  }
}

module.exports = { up };
