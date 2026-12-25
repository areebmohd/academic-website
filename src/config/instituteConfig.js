const fs = require('fs');
const path = require('path');
const { getPreset, ALL_MODULES } = require('./presets');
const { Setting } = require('../db/models');

function getConfigPath() {
  const demo = require('../visitorDemos').currentDemo();
  if (demo) return path.join(demo.dir, 'settings.json');
  return process.env.CONFIG_PATH
    ? path.resolve(process.cwd(), process.env.CONFIG_PATH)
    : path.resolve(process.cwd(), 'institute.config.json');
}

function safeParseJson(value, fallback) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function loadConfigFile() {
  const filePath = getConfigPath();
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function saveConfigFile(config) {
  const filePath = getConfigPath();
  fs.writeFileSync(filePath, JSON.stringify(config, null, 2), 'utf8');
}

function normalizeModules(rawModules, presetModules) {
  const out = {};
  for (const mod of ALL_MODULES) {
    if (rawModules && typeof rawModules[mod] === 'boolean') {
      out[mod] = rawModules[mod];
    } else {
      out[mod] = Boolean(presetModules[mod]);
    }
  }
  return out;
}

function formatSettingsRow(row) {
  const preset = getPreset(row.institute_type);
  return {
    instituteType: row.institute_type,
    instituteName: row.institute_name,
    shortCode: row.short_code,
    logoPath: row.logo_path || null,
    signaturePath: row.signature_path || null,
    address: row.address || '',
    phone: row.phone || '',
    email: row.email || '',
    labels: { ...preset.labels, ...safeParseJson(row.labels_json, {}) },
    grading: row.grading_type || preset.grading,
    academicSession: row.academic_session || '2026-27',
    workingDays: safeParseJson(row.working_days_json, preset.workingDays),
    holidays: safeParseJson(row.holidays_json, []),
    modules: normalizeModules(safeParseJson(row.modules_json, {}), preset.modules),
    parentContact: Boolean(row.parent_contact),
    lowAttendanceThreshold: Number(row.low_attendance_threshold || 75),
    isSetupComplete: Boolean(row.is_setup_complete),
  };
}

/**
 * Resolve effective configuration from DB settings + institute.config.json + preset defaults.
 */
async function getEffectiveConfig() {
  let dbRow = null;
  try {
    dbRow = await Setting.findOne({ order: [['id', 'ASC']] });
  } catch {
    // Table might not exist before migrations run
  }

  if (dbRow) {
    return formatSettingsRow(dbRow);
  }

  const fileCfg = loadConfigFile();
  if (fileCfg) {
    const preset = getPreset(fileCfg.instituteType);
    return {
      ...preset,
      ...fileCfg,
      labels: { ...preset.labels, ...(fileCfg.labels || {}) },
      modules: normalizeModules(fileCfg.modules, preset.modules),
      isSetupComplete: Boolean(fileCfg.isSetupComplete),
    };
  }

  const defaultPreset = getPreset('school');
  return {
    ...defaultPreset,
    instituteName: 'My Institute',
    shortCode: 'MI',
    logoPath: null,
    signaturePath: null,
    address: '',
    phone: '',
    email: '',
    academicSession: '2026-27',
    holidays: [],
    isSetupComplete: false,
  };
}

module.exports = {
  getConfigPath,
  loadConfigFile,
  saveConfigFile,
  formatSettingsRow,
  getEffectiveConfig,
  normalizeModules,
};
