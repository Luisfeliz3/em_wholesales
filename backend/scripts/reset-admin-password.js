const path = require('node:path');
const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('../models/User');

async function resetAdminPassword() {
  if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal.');

  const { parsed } = dotenv.config({ path: path.join(__dirname, '..', '.env') });
  if (!parsed?.MONGO_URI) throw new Error('MONGO_URI is missing from backend/.env.');

  await mongoose.connect(parsed.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const admins = await User.find({ isAdmin: true }).select('_id email password').limit(2).lean();
  if (admins.length !== 1) throw new Error('Expected exactly one admin. No password was changed.');
  const [admin] = admins;

  const mutedOutput = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const terminal = createInterface({ input: process.stdin, output: mutedOutput, terminal: true });
  const control = new AbortController();
  terminal.on('SIGINT', () => control.abort());
  async function ask(label) {
    process.stdout.write(label);
    try {
      return await terminal.question('', { signal: control.signal });
    } finally {
      process.stdout.write('\n');
    }
  }

  let password;
  try {
    console.log(`Resetting ${admin.email} in database ${mongoose.connection.name}. Press Ctrl+C to cancel.`);
    password = await ask('New admin password (hidden): ');
    if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new Error('Choose at least 12 characters and at most 72 UTF-8 bytes.');
    }
    if (password !== await ask('Confirm new password (hidden): ')) {
      throw new Error('Passwords did not match. No password was changed.');
    }
  } finally {
    terminal.close();
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await User.updateOne(
    { _id: admin._id, isAdmin: true, password: admin.password },
    { $set: { password: passwordHash } }
  );
  if (result.modifiedCount !== 1) throw new Error('The account changed during the reset. Try again.');
  console.log('Admin password updated.');
}

resetAdminPassword().catch(error => {
  console.error(error.name === 'AbortError'
    ? 'Reset canceled.'
    : error instanceof mongoose.Error ? 'Database operation failed. Check backend/.env and Atlas access.' : error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
