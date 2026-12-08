import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export default async function globalSetup() {
  const worktree = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));
  const expectedDatabase = path.join(worktree, "database", "visual-qa.sqlite");
  const normalize = (value) => path.resolve(value).replace(/[\\/]+/g, path.sep).toLowerCase();
  const samePath = (left, right) => normalize(left) === normalize(right);

  if (!samePath(process.cwd(), worktree)) {
    throw new Error("Visual-QA setup must run from the isolated worktree root.");
  }
  if (!statSync(expectedDatabase, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("The disposable database/visual-qa.sqlite is required; no fallback database is allowed.");
  }

  const envFile = path.join(worktree, ".env");
  const envEntries = readFileSync(envFile, "utf8").split(/\r?\n/).flatMap((line) => {
    const match = line.match(/^\s*(DB_CONNECTION|DB_DATABASE|DB_URL)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith("#")) return [];
    return [[match[1], match[2].replace(/^(['"])(.*)\1$/, "$2")]];
  });
  const envValues = new Map();
  for (const [key, value] of envEntries) {
    const values = envValues.get(key) ?? [];
    values.push(value);
    envValues.set(key, values);
  }
  for (const key of ["DB_CONNECTION", "DB_DATABASE"]) {
    if (envValues.get(key)?.length !== 1) throw new Error(`Expected exactly one ${key} setting in the worktree .env.`);
  }
  if ((envValues.get("DB_URL")?.length ?? 0) > 1) throw new Error("Ambiguous DB_URL settings in the worktree .env.");

  const connection = process.env.DB_CONNECTION ?? envValues.get("DB_CONNECTION")[0];
  const database = process.env.DB_DATABASE ?? envValues.get("DB_DATABASE")[0];
  const databaseUrl = process.env.DB_URL ?? envValues.get("DB_URL")?.[0] ?? "";
  const configuredDatabase = path.isAbsolute(database) ? database : path.resolve(worktree, database);
  if (connection.toLowerCase() !== "sqlite" || databaseUrl.trim() !== "" || !samePath(configuredDatabase, expectedDatabase)) {
    throw new Error("Visual-QA setup refused: effective Laravel DB config is not the isolated database/visual-qa.sqlite.");
  }

  const resolvedExpectedDatabase = realpathSync(expectedDatabase);
  if (!samePath(resolvedExpectedDatabase, expectedDatabase)) {
    throw new Error("Visual-QA database resolves outside its expected worktree path.");
  }

  const php = "C:\\php\\php84\\php.exe";
  const code = '$path=getenv("SPARKLAND_EXPECTED_VISUAL_QA_DB");$expected=realpath($path);$pdo=new PDO("sqlite:".$path);$pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);$actual=$pdo->query("PRAGMA database_list")->fetch(PDO::FETCH_ASSOC)["file"]??"";if(!$expected||realpath($actual)!==$expected){throw new RuntimeException("Refusing to update a database other than the isolated Visual-QA database.");}$pdo->exec("UPDATE inventory_levels SET on_hand=10,reserved=0 WHERE sku_id=1");';
  execFileSync(php, ["-r", code], {
    cwd: worktree,
    stdio: "inherit",
    env: { ...process.env, SPARKLAND_EXPECTED_VISUAL_QA_DB: resolvedExpectedDatabase },
  });
}
