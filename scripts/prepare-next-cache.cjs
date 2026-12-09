const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const projectDirectory = path.resolve(__dirname, "..");
const linkPath = path.join(projectDirectory, ".next-cache");
const cacheRoot =
  process.env.LOCALAPPDATA ||
  process.env.XDG_CACHE_HOME ||
  path.join(os.homedir(), ".cache");
const cacheDirectory = path.join(cacheRoot, "devcrew");
const cachePath = path.join(cacheDirectory, "next-cache");
const dependencyLinkPath = path.join(cacheDirectory, "node_modules");
const projectDependencies = path.join(projectDirectory, "node_modules");

fs.mkdirSync(cachePath, { recursive: true });

if (!fs.existsSync(projectDependencies)) {
  throw new Error("Project dependencies are missing; install them before starting Next.js.");
}

function ensureJunction(link, target, label) {
  if (fs.existsSync(link)) {
    const linkStats = fs.lstatSync(link);

    if (!linkStats.isSymbolicLink()) {
      throw new Error(
        `${link} already exists and is not a junction. Move it out of the way before starting Next.js.`,
      );
    }

    const currentTarget = fs.realpathSync(link);
    const expectedTarget = fs.realpathSync(target);
    if (currentTarget.toLowerCase() !== expectedTarget.toLowerCase()) {
      throw new Error(
        `${link} points to a different directory. Remove that link before starting Next.js.`,
      );
    }
  } else {
    fs.symlinkSync(
      target,
      link,
      process.platform === "win32" ? "junction" : "dir",
    );
  }

  console.log(`${label}: ${target}`);
}

ensureJunction(linkPath, cachePath, "Next.js build cache");
ensureJunction(dependencyLinkPath, projectDependencies, "Next.js dependencies");
