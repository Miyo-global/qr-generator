// Usage: npm run hash-password -- 'my-password'
// Prints a value for ADMIN_PASSWORD_HASH (format: salthex:hashhex, scrypt N=16384).
import { randomBytes, scryptSync } from "node:crypto";

const pw = process.argv[2];
if (!pw) {
  console.error("Usage: npm run hash-password -- '<password>'");
  process.exit(1);
}
const salt = randomBytes(16);
console.log(`${salt.toString("hex")}:${scryptSync(pw, salt, 64).toString("hex")}`);
