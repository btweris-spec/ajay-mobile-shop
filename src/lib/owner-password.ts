import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export const verifierFormat = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i;
const options = { N:32768, r:8, p:1, maxmem:64*1024*1024 };

export function gmailAddress(input:unknown) {
  if (typeof input !== "string" || input.length > 254) return "";
  const email = input.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+[a-z0-9._-]+)?@gmail\.com$/.test(email)) return "";
  return email;
}

export function checkPassword(password:string, verifier:string) {
  const [,salt,digest]=verifier.split("$");
  const actual = scryptSync(password, Buffer.from(salt,"hex"),64,options);
  return timingSafeEqual(Buffer.from(digest,"hex"),actual);
}

export function newVerifier(newPassword:string) {
  const salt=randomBytes(16);
  const hash=scryptSync(newPassword,salt,64,options);
  const verifier=["scrypt",salt.toString("hex"),hash.toString("hex")].join("$");
  return verifier;
}
