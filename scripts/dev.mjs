import "dotenv/config";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
const children = [];
let pg;
function run(args, background = false) {
  const proc = spawn(process.execPath, args, {
    stdio: "inherit",
    env: process.env,
    windowsHide: true,
  });
  children.push(proc);
  return new Promise((resolve, reject) => {
    proc.once("error", reject);
    proc.once("exit", (code) =>
      code === 0 ? resolve() : reject(Error(args[0] + " exited " + code)),
    );
    if (background) resolve();
  });
}
async function stop() {
  for (const c of children) c.kill();
  if (pg) await pg.stop();
  process.exit();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
if (!process.env.DATABASE_URL) {
  await mkdir(".local", { recursive: true });
  const key = ".local/practice-password",
    fresh = !existsSync(".local/pg/PG_VERSION");
  if (!existsSync(key))
    await writeFile(key, randomBytes(24).toString("hex"), { mode: 0o600 });
  const password = (await readFile(key, "utf8")).trim(),
    port = 55437;
  pg = new EmbeddedPostgres({
    databaseDir: path.resolve(".local/pg"),
    port,
    password,
    authMethod: "scram-sha-256",
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
    onLog: () => {},
  });
  if (fresh) await pg.initialise();
  await pg.start();
  process.env.DATABASE_URL =
    "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/postgres";
  process.env.LOCAL_DEMO = "1";
  await run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  if (!(await db.settings.findUnique({ where: { id: 1 } }))) {
    await mkdir(".local/media", { recursive: true });
    const seeds = [
      ["Pepper", "Black pepper", 220000, 240000],
      ["Cinnamon", "Cinnamon quills", 320000, 360000],
      ["Cloves", "Whole cloves", 260000, 285000],
    ];
    const rows = [];
    for (const [name, product, buy, sell] of seeds) {
      const images = [];
      for (let i = 0; i < 2; i++) {
        const id = randomUUID();
        for (const size of ["large", "small"])
          await copyFile(
            "frontend/public/brand/practice-" + name.toLowerCase() + ".webp",
            ".local/media/" + id + "-" + size + ".webp",
          );
        images.push("/demo-media/" + id + "-large.webp");
      }
      rows.push(
        db.category.create({
          data: {
            name,
            image: images[0],
            products: {
              create: {
                name: product,
                unit: "kg",
                buy,
                sell,
                visible: true,
                image: images[1],
              },
            },
          },
        }),
      );
    }
    await db.$transaction([db.settings.create({ data: { id: 1 } }), ...rows]);
  }
  await db.$disconnect();
}
await run(["node_modules/tsx/dist/cli.mjs", "watch", "backend/index.ts"], true);
await run([
  "node_modules/vite/bin/vite.js",
  "frontend",
  "--host",
  "127.0.0.1",
  "--port",
  "5173",
  "--strictPort",
]);
await stop();
