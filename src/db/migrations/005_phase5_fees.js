const { DataTypes } = require('sequelize');

async function up(queryInterface) {
  await queryInterface.createTable('fee_structures', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    group_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'groups', key: 'id' }, onDelete: 'SET NULL' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    period: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'session' },
    amount: { type: DataTypes.FLOAT, allowNull: false },
    due_date: { type: DataTypes.STRING(30), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.createTable('fee_assignments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    student_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    fee_structure_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'fee_structures', key: 'id' }, onDelete: 'SET NULL' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    total_amount: { type: DataTypes.FLOAT, allowNull: false },
    discount_amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    net_amount: { type: DataTypes.FLOAT, allowNull: false },
    paid_amount: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
    due_date: { type: DataTypes.STRING(30), allowNull: true },
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });

  await queryInterface.addIndex('fee_assignments', ['student_id', 'status'], { name: 'idx_fee_assign_stu_status' });

  await queryInterface.createTable('payments', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    fee_assignment_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'fee_assignments', key: 'id' }, onDelete: 'CASCADE' },
    student_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'students', key: 'id' }, onDelete: 'CASCADE' },
    amount: { type: DataTypes.FLOAT, allowNull: false },
    method: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'cash' },
    reference_no: { type: DataTypes.STRING(100), allowNull: true },
    paid_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    recorded_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  });

  await queryInterface.createTable('receipts', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    payment_id: { type: DataTypes.INTEGER, allowNull: false, unique: true, references: { model: 'payments', key: 'id' }, onDelete: 'CASCADE' },
    receipt_number: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    issued_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  });
}

async function down(queryInterface) {
  await queryInterface.dropTable('receipts');
  await queryInterface.dropTable('payments');
  await queryInterface.dropTable('fee_assignments');
  await queryInterface.dropTable('fee_structures');
}

module.exports = { up, down };
