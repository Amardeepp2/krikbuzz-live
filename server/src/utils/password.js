import bcrypt from 'bcrypt';

// Fixed dummy hash used when a login email does not exist to reduce timing discrepancies.
// Represents a random unguessable secret hashed with cost 12.
const DUMMY_HASH = '$2b$12$CwTycUXWue0Thq9StjUM0uJ8u2z1K0l6d9O5F5q6r0x3j7P1l1q2K';

export async function hashPassword(plainPassword, rounds = 12) {
  return bcrypt.hash(plainPassword, rounds);
}

export async function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

export async function dummyPasswordVerify(plainPassword) {
  return bcrypt.compare(plainPassword, DUMMY_HASH);
}
