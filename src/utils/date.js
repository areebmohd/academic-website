function today(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: process.env.TZ || 'Asia/Kolkata' });
}

module.exports = { today };
