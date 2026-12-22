const { DataTypes: D } = require('sequelize');

const id = () => ({ type: D.INTEGER, primaryKey: true, autoIncrement: true });
const tables = {
  integration_settings: { id: id(), options: D.JSON },
  whatsapp_groups: {
    id: id(), group_id: { type: D.INTEGER, references: { model: 'groups', key: 'id' }, onDelete: 'CASCADE' },
    name: D.STRING, audience: D.STRING, invite: D.STRING, visible: D.BOOLEAN,
  },
  upi_claims: {
    id: id(), fee_assignment_id: { type: D.INTEGER, references: { model: 'fee_assignments', key: 'id' } },
    student_id: D.INTEGER, amount: D.DECIMAL(14, 2), reference: D.STRING, payee: D.STRING,
    status: D.STRING, submitted_at: D.DATE, reviewed_at: D.DATE, reviewed_by: D.INTEGER,
    reason: D.STRING, payment_id: D.INTEGER, proof: D.TEXT, has_proof: D.BOOLEAN,
  },
};

async function up(q, transaction) {
  for (const [name, fields] of Object.entries(tables)) await q.createTable(name, fields, { transaction });
  await q.addIndex('upi_claims', ['student_id', 'status'], { transaction });
  await q.addIndex('upi_claims', ['fee_assignment_id'], { transaction, unique: true, where: { status: 'pending' } });
  await q.addIndex('upi_claims', ['reference'], { transaction, unique: true, where: { status: 'pending' } });
  await q.addColumn('payments', 'upi_reference', D.STRING, { transaction });
  await q.addIndex('payments', ['upi_reference'], { transaction, unique: true });
}

module.exports = { up, tables, transactional: true };
