const Module = require("node:module");
const path = require("node:path");

const projectDirectory = path.resolve(__dirname, "..");
const projectDependencies = path.join(projectDirectory, "node_modules");

require("./prepare-next-cache.cjs");

process.env.NODE_PATH = [projectDependencies, process.env.NODE_PATH]
  .filter(Boolean)
  .join(path.delimiter);
Module._initPaths();

require(path.join(projectDependencies, "next", "dist", "bin", "next"));
