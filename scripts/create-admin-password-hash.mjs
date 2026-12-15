import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { stdin, stdout } from "node:process";

function readHidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal so the password stays hidden.");
  }

  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();
    let value = "";
    function finish(error) {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    }
    function onData(chunk) {
      for (const character of chunk) {
        if (character === "\u0003") return finish(new Error("Cancelled."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") value = value.slice(0, -1);
        else if (character >= " ") value += character;
      }
    }
    stdin.on("data", onData);
  });
}

try {
  const password = await readHidden("Choose an admin password: ");
  const confirm = await readHidden("Confirm the admin password: ");
  if (password.length < 14) throw new Error("Use at least 14 characters.");
  const left = Buffer.from(password);
  const right = Buffer.from(confirm);
  if (left.length !== right.length || !timingSafeEqual(left, right)) throw new Error("Passwords did not match.");
  const salt = randomBytes(16);
  const digest = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  stdout.write(`ADMIN_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${digest.toString("hex")}\n`);
} catch (error) {
  stdout.write(`${error instanceof Error ? error.message : "Could not create password hash."}\n`);
  process.exitCode = 1;
}
