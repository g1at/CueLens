'use strict';
// Browser tests use only file input, local mocks and loopback connections.
const cp = require('node:child_process');
const path = require('node:path');
process.chdir(path.resolve(__dirname, '..'));
for (const name of ['build', 'tests/videocheck', 'tests/framingcheck', 'tests/apicheck', 'tests/long']) {
  cp.execFileSync(process.execPath, [name + '.cjs', 'CueLens.html'], {stdio:'inherit', windowsHide:true});
}
