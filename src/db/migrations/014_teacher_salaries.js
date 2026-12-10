const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes('teacher_salaries')) {
    await queryInterface.createTable('teacher_salaries', {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      teacher_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      month: { type: DataTypes.STRING(7), allowNull: false },
      base_salary: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      bonus: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      deductions: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      net_salary: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(24), allowNull: false, defaultValue: 'pending' },
      paid_date: { type: DataTypes.STRING(20), allowNull: true },
      payment_method: { type: DataTypes.STRING(32), allowNull: true },
      reference_no: { type: DataTypes.STRING(120), allowNull: true },
      notes: { type: DataTypes.STRING(500), allowNull: true },
      created_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    });
    await queryInterface.addIndex('teacher_salaries', ['teacher_id', 'month'], { unique: true });
  }
}

module.exports = { up };
