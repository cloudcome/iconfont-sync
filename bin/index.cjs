#!/usr/bin/env node
const { runCommand } = require('../dist/index.cjs');

runCommand(process.argv.slice(2))
  .then((succeeded) => {
    if (!succeeded) {
      process.exitCode = 1;
    }
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
