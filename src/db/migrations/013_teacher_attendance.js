const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('teacher_attendance')) {
    await queryInterface.createTable('teacher_attendance', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      teacher_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      date: { type: DataTypes.STRING(20), allowNull: false },
      status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'present' },
      remarks: { type: DataTypes.STRING(255), allowNull: true },
      marked_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    await queryInterface.addIndex('teacher_attendance', ['teacher_id', 'date'], { unique: true });
  }
}

module.exports = { up };
